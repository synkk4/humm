import SwiftUI
import WidgetKit

struct Moment: TimelineEntry {
    let date: Date
    var mood = "check in"
    var progress = "plan today"
    var week: [Int] = []
}
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Moment { Moment(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) {
        completion(current())
    }
    func current() -> Moment {
        var entry = Moment(date: Date())
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        if let raw = UserDefaults(suiteName: "group.com.synkk4.humm")?.string(forKey: "today"),
           let json = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any],
           json["day"] as? String == formatter.string(from: entry.date) {
            entry.mood = json["mood"] as? String ?? entry.mood
            entry.progress = json["progress"] as? String ?? entry.progress
            entry.week = json["week"] as? [Int] ?? []
        }
        return entry
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
        let midnight = Calendar.current.dateInterval(of: .day, for: Date())!.end
        completion(Timeline(entries: [current(), Moment(date: midnight)], policy: .atEnd))
    }
}
struct Card: View {
    let entry: Moment
    let weekly: Bool
    var body: some View {
        let content = VStack(alignment: .leading, spacing: 10) {
            Text(weekly ? "this week" : "humm").foregroundStyle(.purple)
            if weekly {
                HStack(spacing: 4) {
                    ForEach(Array(entry.week.enumerated()), id: \.offset) { _, value in
                        Capsule().fill(value == 0 ? Color.gray : Color.purple)
                            .frame(height: CGFloat(6 + value * 8))
                    }
                }
            } else { Text(entry.mood).bold() }
            Text(entry.progress).font(.caption)
        }.font(.system(.body, design: .monospaced))
        if #available(iOSApplicationExtension 17.0, *) {
            content.containerBackground(.background, for: .widget)
        } else { content.padding() }
    }
}
struct HummWidget: Widget {
    init() { self.weekly = false }
    init(weekly: Bool) { self.weekly = weekly }
    let weekly: Bool
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: weekly ? "week" : "today", provider: Provider()) {
            Card(entry: $0, weekly: weekly)
        }.configurationDisplayName(weekly ? "mood week" : "today")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
@main struct HummWidgets: WidgetBundle {
    var body: some Widget {
        HummWidget(weekly: false)
        HummWidget(weekly: true)
    }
}
