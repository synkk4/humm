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
