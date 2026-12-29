import Foundation

struct PersistedAppData: Codable {
    var tasks: [ScheduledTask] = []
    var callRecords: [CallRecord] = []
    var whatsappLogs: [WhatsAppLogItem] = []
    var settings: AppSettings = AppSettings()
}

final class LocalStore {
    private let fileURL: URL
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    init(filename: String = "mitra_personal_data.json") {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
        self.fileURL = docs.appendingPathComponent(filename)

        let enc = JSONEncoder()
        enc.dateEncodingStrategy = .iso8601
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        self.encoder = enc

        let dec = JSONDecoder()
        dec.dateDecodingStrategy = .iso8601
        self.decoder = dec
    }

    func load() -> PersistedAppData {
        guard FileManager.default.fileExists(atPath: fileURL.path),
              let data = try? Data(contentsOf: fileURL),
              let decoded = try? decoder.decode(PersistedAppData.self, from: data) else {
            return seedData()
        }
        return decoded
    }

    func save(_ payload: PersistedAppData) {
        do {
            let data = try encoder.encode(payload)
            try data.write(to: fileURL, options: .atomic)
        } catch {
            print("[LocalStore] save failed: \(error.localizedDescription)")
        }
    }

    private func seedData() -> PersistedAppData {
        let tomorrow10 = Calendar.current.date(
            bySettingHour: 10,
            minute: 0,
            second: 0,
            of: Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date()
        ) ?? Date().addingTimeInterval(3600 * 12)

        let tomorrow17 = Calendar.current.date(
            bySettingHour: 17,
            minute: 0,
            second: 0,
            of: Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date()
        ) ?? Date().addingTimeInterval(3600 * 18)

        let sampleCall = ScheduledTask(
            title: "Starbucks Meeting Reminder",
            instruction: "Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks",
            script: "Hello! I am Ankit Gupta's AI call assistant. I wanted to inform you that Ankit Gupta has requested you to come to Starbucks at 6pm onwards for a meeting. Please let me know your response.",
            whatsappMessage: "Hi Rahul, this is Ankit Gupta's AI assistant. Ankit requested you to join the meeting at Starbucks at 6pm onwards tomorrow. Please confirm if you can make it!",
            recipients: [ContactRecipient(name: "Rahul Sharma", phone: "+919876543210")],
            languageCode: "en-IN",
            channel: .callThenWhatsApp,
            mode: .onDeviceFree,
            scheduledFor: tomorrow10,
            discloseAI: true,
            sendFollowUpOnWhatsApp: true,
            status: .scheduled
        )

        let sampleHindiWA = ScheduledTask(
            title: "Dinner Confirmation (Hindi)",
            instruction: "Send Hindi WhatsApp message to Amit asking if he is free for dinner tonight at 8:30pm",
            script: "नमस्ते! मैं अंकित गुप्ता का AI कॉल असिस्टेंट बोल रहा हूँ। अंकित ने पूछा है कि क्या आप आज रात 8:30 बजे डिनर के लिए फ्री हैं? कृपया अपना जवाब बताएं।",
            whatsappMessage: "नमस्ते अमित, यह अंकित गुप्ता का AI असिस्टेंट है। क्या आप आज रात 8:30 बजे डिनर के लिए फ्री हैं? कृपया कन्फर्म करें।",
            recipients: [ContactRecipient(name: "Amit Verma", phone: "+919811122233")],
            languageCode: "hi-IN",
            channel: .whatsapp,
            mode: .onDeviceFree,
            scheduledFor: tomorrow17,
            discloseAI: true,
            sendFollowUpOnWhatsApp: false,
            status: .scheduled
        )

        let pastCall = CallRecord(
            taskId: nil,
            recipientName: "Priya Nair",
            recipientPhone: "+919820011223",
            languageCode: "en-IN",
            startedAt: Date().addingTimeInterval(-3600 * 5),
            durationSeconds: 42,
            mode: .onDeviceFree,
            outcome: "Confirmed (Simulator Demo)",
            summary: "Priya confirmed she will reach the office by 4:30pm with the signed documents.",
            nextStep: "Send Starbucks location pin on WhatsApp 30 minutes before.",
            transcript: [
                TranscriptLine(speaker: .assistant, text: "Hello! I am Ankit Gupta's AI call assistant. Ankit requested to confirm if you are bringing the signed documents by 4:30pm today. Please let me know your response.", timestamp: Date().addingTimeInterval(-3600 * 5)),
                TranscriptLine(speaker: .recipient, text: "Yes, tell Ankit I will reach by 4:30pm with the documents.", timestamp: Date().addingTimeInterval(-3600 * 5 + 15)),
                TranscriptLine(speaker: .assistant, text: "Thank you, Priya! I have noted that and will inform Ankit Gupta right away. Have a great day.", timestamp: Date().addingTimeInterval(-3600 * 5 + 26))
            ],
            followUpSent: true
        )

        let sampleLog = WhatsAppLogItem(
            direction: "outbound",
            contactName: "Priya Nair",
            phone: "+919820011223",
            text: "Thanks for confirming, Priya! Ankit noted you'll arrive by 4:30pm with the signed documents.",
            isVoiceNote: false,
            languageCode: "en-IN",
            timestamp: Date().addingTimeInterval(-3600 * 5 + 45),
            status: "demo"
        )

        return PersistedAppData(
            tasks: [sampleCall, sampleHindiWA],
            callRecords: [pastCall],
            whatsappLogs: [sampleLog],
            settings: AppSettings()
        )
    }
}
