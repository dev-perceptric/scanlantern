import ExpoModulesCore
import UserNotifications

struct ReminderRecord: Record {
  @Field var id: String = ""
  /// Such as "2027-04-02".
  @Field var day: String = ""
  @Field var title: String = ""
  @Field var text: String = ""
}

/// Notifications this phone shows by itself, on a day picked ahead of time.
enum Reminders {
  private static let prefix = "expiry-"
  /// Late enough that nobody is woken up.
  private static let hour = 10

  static func ask() async throws -> Bool {
    try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
  }

  /// Replaces every waiting reminder with this list.
  static func set(_ reminders: [ReminderRecord]) async throws {
    let center = UNUserNotificationCenter.current()
    let old = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(prefix) }
    center.removePendingNotificationRequests(withIdentifiers: old)
    for reminder in reminders {
      let parts = reminder.day.split(separator: "-").compactMap { Int($0) }
      guard parts.count == 3 else { continue }
      let content = UNMutableNotificationContent()
      content.title = reminder.title
      content.body = reminder.text
      content.sound = .default
      let trigger = UNCalendarNotificationTrigger(dateMatching: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: hour), repeats: false)
      try await center.add(UNNotificationRequest(identifier: prefix + reminder.id, content: content, trigger: trigger))
    }
  }
}
