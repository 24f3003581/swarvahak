import Foundation
import SwiftUI
import UIKit

@MainActor
final class AppState: ObservableObject {
    @Published var tasks: [ScheduledTask] = []
    @Published var callRecords: [CallRecord] = []
    @Published var whatsappLogs: [WhatsAppLogItem] = []
    @Published var settings: AppSettings = AppSettings()

    @Published var geminiAPIKey: String = ""
    @Published var relayToken: String = ""

    @Published var relayOnline: Bool = false
    @Published var relayHealth: RelayHealthResponse?
    @Published var whatsappState: WhatsAppConnectionState = .disconnected
    @Published var whatsappQR: String?
    @Published var whatsappPhone: String?
    @Published var toastMessage: String?

    @Published var activeSimulationTask: ScheduledTask?
    @Published var composerInitialPrompt: String = ""
    @Published var showComposerSheet: Bool = false
    @Published var selectedTab: Int = 0

    let speech = SpeechService()
    let contacts = ContactsService()
    private let store = LocalStore()

    init() {
        let loaded = store.load()
        self.tasks = loaded.tasks
        self.callRecords = loaded.callRecords
        self.whatsappLogs = loaded.whatsappLogs
        self.settings = loaded.settings
        self.geminiAPIKey = KeychainStore.load(.geminiAPIKey)
        self.relayToken = KeychainStore.load(.relayToken)

        NotificationService.shared.configure()
        NotificationService.shared.onAction = { [weak self] action, taskId in
            guard let self else { return }
            self.handleNotificationAction(action, taskId: taskId)
        }
    }

    var relayClient: RelayClient {
        RelayClient(baseURL: settings.relayBaseURL, token: relayToken)
    }

    var upcomingTasks: [ScheduledTask] {
        tasks.filter { $0.isUpcoming }.sorted { $0.scheduledFor < $1.scheduledFor }
    }

    var pastTasks: [ScheduledTask] {
        tasks.filter { !$0.isUpcoming }.sorted { $0.scheduledFor > $1.scheduledFor }
    }

    var hasGeminiKey: Bool {
        GeminiService.isConfigured(geminiAPIKey)
    }

    func persist() {
        store.save(PersistedAppData(
            tasks: tasks,
            callRecords: callRecords,
            whatsappLogs: whatsappLogs,
            settings: settings
        ))
    }

    func saveSecrets(geminiKey: String, relayToken: String) {
        self.geminiAPIKey = geminiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        self.relayToken = relayToken.trimmingCharacters(in: .whitespacesAndNewlines)
        KeychainStore.save(self.geminiAPIKey, for: .geminiAPIKey)
        KeychainStore.save(self.relayToken, for: .relayToken)
        showToast("Saved keys securely to iPhone Keychain.")
    }

    func showToast(_ message: String) {
        toastMessage = message
        Task {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            if self.toastMessage == message {
                self.toastMessage = nil
            }
        }
    }

    func addTask(_ task: ScheduledTask) async {
        var copy = task
        if copy.mode == .cloudRelay && relayClient.isConfigured {
            do {
                let res = try await relayClient.scheduleTask(
                    copy,
                    ownerName: settings.ownerName,
                    callerID: settings.verifiedCallerID
                )
                copy.relayTaskId = res.id
                showToast("Scheduled on Cloud Relay for autonomous delivery!")
            } catch {
                copy.mode = .onDeviceFree
                copy.lastError = "Cloud Relay unreachable — saved as iPhone Free reminder."
                showToast("Relay unreachable; scheduled local iPhone reminder.")
            }
        } else {
            _ = await NotificationService.shared.requestPermission()
            NotificationService.shared.scheduleNotification(for: copy)
            showToast("Scheduled on iPhone (Free Mode) with notification!")
        }

        tasks.insert(copy, at: 0)
        persist()
    }

    func cancelTask(_ task: ScheduledTask) {
        if let idx = tasks.firstIndex(where: { $0.id == task.id }) {
            tasks[idx].status = .cancelled
            NotificationService.shared.cancelNotification(taskId: task.id)
            persist()
            showToast("Task cancelled.")
        }
    }

    func deleteTask(_ task: ScheduledTask) {
        NotificationService.shared.cancelNotification(taskId: task.id)
        tasks.removeAll { $0.id == task.id }
        persist()
    }

    func addCallRecord(_ record: CallRecord) {
        callRecords.insert(record, at: 0)
        if let taskId = record.taskId,
           let idx = tasks.firstIndex(where: { $0.id == taskId }) {
            tasks[idx].status = .completed
        }
        persist()
    }

    func openNativeCall(phone: String) {
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        guard !digits.isEmpty, let url = URL(string: "tel://\(digits)") else {
            showToast("Invalid phone number.")
            return
        }
        UIApplication.shared.open(url)
    }

    func openWhatsAppDeepLink(phone: String, name: String, message: String, languageCode: String) {
        let digits = phone.filter { $0.isNumber }
        let encoded = message.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        let urlString = digits.isEmpty ? "whatsapp://send?text=\(encoded)" : "whatsapp://send?phone=\(digits)&text=\(encoded)"
        if let url = URL(string: urlString), UIApplication.shared.canOpenURL(url) {
            UIApplication.shared.open(url)
            whatsappLogs.insert(WhatsAppLogItem(
                direction: "outbound",
                contactName: name,
                phone: phone,
                text: message,
                languageCode: languageCode,
                status: "opened_in_wa"
            ), at: 0)
            persist()
        } else {
            // Fallback to wa.me HTTPS link (works even in Simulator or Safari!)
            let webString = digits.isEmpty ? "https://wa.me/?text=\(encoded)" : "https://wa.me/\(digits)?text=\(encoded)"
            if let webURL = URL(string: webString) {
                UIApplication.shared.open(webURL)
            }
            whatsappLogs.insert(WhatsAppLogItem(
                direction: "outbound",
                contactName: name,
                phone: phone,
                text: message,
                languageCode: languageCode,
                status: "drafted"
            ), at: 0)
            persist()
            showToast("Draft saved! Install WhatsApp on iPhone to open directly.")
        }
    }

    func sendWhatsAppViaRelayOrFallback(phone: String, name: String, message: String, languageCode: String) async {
        if relayClient.isConfigured && whatsappState == .connected {
            do {
                try await relayClient.sendWhatsAppMessage(to: phone, name: name, text: message, languageCode: languageCode)
                whatsappLogs.insert(WhatsAppLogItem(
                    direction: "outbound",
                    contactName: name,
                    phone: phone,
                    text: message,
                    languageCode: languageCode,
                    status: "sent_via_relay"
                ), at: 0)
                persist()
                showToast("Sent on WhatsApp automatically!")
                return
            } catch {
                showToast("Relay send failed — opening WhatsApp instead.")
            }
        }
        openWhatsAppDeepLink(phone: phone, name: name, message: message, languageCode: languageCode)
    }

    func refreshRelayStatus() async {
        guard relayClient.isConfigured else {
            relayOnline = false
            relayHealth = nil
            whatsappState = .disconnected
            return
        }
        do {
            let health = try await relayClient.fetchHealth()
            relayOnline = health.ok
            relayHealth = health
            await refreshWhatsAppStatus()
        } catch {
            relayOnline = false
            relayHealth = nil
        }
    }

    func refreshWhatsAppStatus() async {
        guard relayClient.isConfigured else { return }
        do {
            let st = try await relayClient.fetchWhatsAppStatus()
            whatsappState = WhatsAppConnectionState(rawValue: st.state) ?? .disconnected
            whatsappQR = st.qr
            whatsappPhone = st.phone
        } catch {
            // Leave existing state quietly
        }
    }

    func startWhatsAppQRPairing() async {
        guard relayClient.isConfigured else {
            showToast("Add your Cloud Relay URL in Settings to link WhatsApp via QR.")
            return
        }
        do {
            whatsappState = .connecting
            let st = try await relayClient.startWhatsAppPairing()
            whatsappState = WhatsAppConnectionState(rawValue: st.state) ?? .qrReady
            whatsappQR = st.qr
            whatsappPhone = st.phone
        } catch {
            whatsappState = .error
            showToast("Could not request QR: \(error.localizedDescription)")
        }
    }

    func syncAwayMode() async {
        persist()
        guard relayClient.isConfigured else { return }
        do {
            try await relayClient.syncAwaySettings(settings.away)
            showToast(settings.away.enabled ? "Away Auto-Reply enabled on Cloud Relay." : "Away Auto-Reply paused.")
        } catch {
            showToast("Saved locally (Cloud Relay offline).")
        }
    }

    func startSimulation(for task: ScheduledTask) {
        activeSimulationTask = task
    }

    func openComposer(with prompt: String = "") {
        composerInitialPrompt = prompt
        showComposerSheet = true
    }

    private func handleNotificationAction(_ action: String, taskId: UUID) {
        guard let task = tasks.first(where: { $0.id == taskId }) else { return }
        switch action {
        case NotificationActionID.callNow:
            if let first = task.recipients.first {
                openNativeCall(phone: first.normalizedPhone)
            }
        case NotificationActionID.sendWhatsApp:
            if let first = task.recipients.first {
                openWhatsAppDeepLink(phone: first.normalizedPhone, name: first.name, message: task.whatsappMessage, languageCode: task.languageCode)
            }
        default:
            startSimulation(for: task)
        }
    }
}
