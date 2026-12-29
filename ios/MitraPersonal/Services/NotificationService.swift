import Foundation
import UserNotifications

enum NotificationActionID {
    static let category = "MITRA_SCHEDULED_TASK"
    static let callNow = "MITRA_CALL_NOW"
    static let sendWhatsApp = "MITRA_SEND_WA"
    static let simulate = "MITRA_SIMULATE"
}

final class NotificationService: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationService()
    var onAction: ((String, UUID) -> Void)?

    private override init() {
        super.init()
    }

    func configure() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self

        let callAction = UNNotificationAction(identifier: NotificationActionID.callNow, title: "Call Now (SIM)", options: [.foreground])
        let waAction = UNNotificationAction(identifier: NotificationActionID.sendWhatsApp, title: "Open WhatsApp", options: [.foreground])
        let simAction = UNNotificationAction(identifier: NotificationActionID.simulate, title: "Run AI Assistant", options: [.foreground])
        let category = UNNotificationCategory(
            identifier: NotificationActionID.category,
            actions: [simAction, callAction, waAction],
            intentIdentifiers: [],
            options: []
        )
        center.setNotificationCategories([category])
    }

    func requestPermission() async -> Bool {
        let center = UNUserNotificationCenter.current()
        return (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    func scheduleNotification(for task: ScheduledTask) {
        let center = UNUserNotificationCenter.current()
        let content = UNMutableNotificationContent()
        let who = task.recipients.map(\.name).joined(separator: ", ")
        content.title = "Mitra Reminder: \(task.title)"
        content.subtitle = who.isEmpty ? task.channel.label : "For \(who) • \(task.language.shortTag)"
        content.body = task.script
        content.sound = .default
        content.categoryIdentifier = NotificationActionID.category
        content.userInfo = ["taskId": task.id.uuidString]

        let interval = max(5, task.scheduledFor.timeIntervalSinceNow)
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
        let request = UNNotificationRequest(identifier: task.id.uuidString, content: content, trigger: trigger)
        center.add(request)
    }

    func cancelNotification(taskId: UUID) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [taskId.uuidString])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .list])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        if let rawId = response.notification.request.content.userInfo["taskId"] as? String,
           let uuid = UUID(uuidString: rawId) {
            DispatchQueue.main.async {
                self.onAction?(response.actionIdentifier, uuid)
            }
        }
        completionHandler()
    }
}
