import WidgetKit
import UIKit

@_cdecl("humm_update")
public func update(_ pointer: UnsafePointer<CChar>, _ tap: Bool) {
    let value = String(cString: pointer)
    DispatchQueue.main.async {
        if tap { UINotificationFeedbackGenerator().notificationOccurred(.success) }
        guard let suite = UserDefaults(suiteName: "group.com.synkk4.humm"),
              suite.string(forKey: "today") != value else { return }
        suite.set(value, forKey: "today")
        WidgetCenter.shared.reloadAllTimelines()
    }
}

import AVFoundation

private var effects = [AVAudioPlayer]()

@_cdecl("humm_play")
public func playEffect(_ pointer: UnsafePointer<CChar>, _ volume: Double, _ strength: Double) {
    let encoded = String(cString: pointer)
    DispatchQueue.main.async {
        if strength > 0 {
            let feedback = UIImpactFeedbackGenerator(style: .medium)
            feedback.prepare()
            feedback.impactOccurred(intensity: CGFloat(min(strength, 1)))
        }
        guard volume > 0, let data = Data(base64Encoded: encoded) else { return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, options: [.mixWithOthers])
            try session.setActive(true)
            let player = try AVAudioPlayer(data: data)
            effects.removeAll { !$0.isPlaying }
            if effects.count >= 5 { effects.removeFirst().stop() }
            player.volume = Float(min(volume, 1))
            effects.append(player)
            player.play()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
                effects.removeAll { !$0.isPlaying }
                if effects.isEmpty { try? session.setActive(false) }
            }
        } catch { NSLog("humm audio unavailable: %@", error.localizedDescription) }
    }
}

private final class Nearby: NSObject, NetServiceBrowserDelegate, NetServiceDelegate {
    let browser = NetServiceBrowser()
    var services = [NetService]()
    var hosts = [[String]]()
    var failed = false

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        services.append(service)
        service.delegate = self
        service.resolve(withTimeout: 2)
    }
    func netServiceBrowser(_ browser: NetServiceBrowser, didNotSearch errorDict: [String : NSNumber]) {
        failed = true
    }
    func netServiceDidResolveAddress(_ sender: NetService) {
        guard sender.port == 48627 else { return }
        for data in sender.addresses ?? [] {
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            let ok = data.withUnsafeBytes { raw -> Bool in
                guard let address = raw.bindMemory(to: sockaddr.self).baseAddress,
                      address.pointee.sa_family == sa_family_t(AF_INET) else { return false }
                return getnameinfo(address, socklen_t(data.count), &host, socklen_t(NI_MAXHOST), nil, 0, NI_NUMERICHOST) == 0
            }
            if ok { hosts.append([sender.name, String(cString: host)]) }
        }
    }
}

// Called from Tauri's blocking pool, on a dedicated run loop for this search.
@_cdecl("humm_discover")
public func discover(_ out: UnsafeMutablePointer<UInt8>, _ capacity: Int32) -> Int32 {
    let nearby = Nearby()
    nearby.browser.delegate = nearby
    nearby.browser.searchForServices(ofType: "_humm._tcp.", inDomain: "local.")
    RunLoop.current.run(until: Date(timeIntervalSinceNow: 3))
    nearby.browser.stop()
    nearby.services.forEach { $0.stop() }
    guard !nearby.failed, let data = try? JSONSerialization.data(withJSONObject: nearby.hosts),
          data.count <= Int(capacity) else { return 0 }
    data.copyBytes(to: out, count: data.count)
    return Int32(data.count)
}
