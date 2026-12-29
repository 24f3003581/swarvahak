import Foundation

// MARK: - Languages

struct LanguageOption: Identifiable, Codable, Hashable {
    let code: String          // e.g., "en-IN"
    let label: String         // e.g., "English (India)"
    let nativeName: String    // e.g., "English"
    let shortTag: String      // e.g., "EN-IN"
    let twilioVoice: String   // e.g., "Polly.Aditi" or "Google.en-IN-Neural2-A"

    var id: String { code }

    static let all: [LanguageOption] = [
        LanguageOption(code: "en-IN", label: "English (India)", nativeName: "English (IN)", shortTag: "EN-IN", twilioVoice: "Google.en-IN-Neural2-A"),
        LanguageOption(code: "hi-IN", label: "Hindi", nativeName: "हिन्दी", shortTag: "HI", twilioVoice: "Google.hi-IN-Neural2-A"),
        LanguageOption(code: "hi-Latn", label: "Hinglish", nativeName: "Hinglish", shortTag: "HI-EN", twilioVoice: "Google.hi-IN-Neural2-A"),
        LanguageOption(code: "en-US", label: "English (US)", nativeName: "English (US)", shortTag: "EN-US", twilioVoice: "Google.en-US-Neural2-F"),
        LanguageOption(code: "en-GB", label: "English (UK)", nativeName: "English (UK)", shortTag: "EN-GB", twilioVoice: "Google.en-GB-Neural2-A"),
        LanguageOption(code: "ta-IN", label: "Tamil", nativeName: "தமிழ்", shortTag: "TA", twilioVoice: "Google.ta-IN-Wavenet-A"),
        LanguageOption(code: "te-IN", label: "Telugu", nativeName: "తెలుగు", shortTag: "TE", twilioVoice: "Google.te-IN-Standard-A"),
        LanguageOption(code: "mr-IN", label: "Marathi", nativeName: "मराठी", shortTag: "MR", twilioVoice: "Google.mr-IN-Wavenet-A"),
        LanguageOption(code: "bn-IN", label: "Bengali", nativeName: "বাংলা", shortTag: "BN", twilioVoice: "Google.bn-IN-Wavenet-A"),
        LanguageOption(code: "gu-IN", label: "Gujarati", nativeName: "ગુજરાતી", shortTag: "GU", twilioVoice: "Google.gu-IN-Wavenet-A"),
        LanguageOption(code: "kn-IN", label: "Kannada", nativeName: "ಕನ್ನಡ", shortTag: "KN", twilioVoice: "Google.kn-IN-Wavenet-A"),
        LanguageOption(code: "pa-IN", label: "Punjabi", nativeName: "ਪੰਜਾਬੀ", shortTag: "PA", twilioVoice: "Google.pa-IN-Wavenet-A"),
        LanguageOption(code: "ml-IN", label: "Malayalam", nativeName: "മലയാളം", shortTag: "ML", twilioVoice: "Google.ml-IN-Wavenet-A"),
        LanguageOption(code: "es-ES", label: "Spanish", nativeName: "Español", shortTag: "ES", twilioVoice: "Google.es-ES-Neural2-A"),
        LanguageOption(code: "fr-FR", label: "French", nativeName: "Français", shortTag: "FR", twilioVoice: "Google.fr-FR-Neural2-A"),
        LanguageOption(code: "de-DE", label: "German", nativeName: "Deutsch", shortTag: "DE", twilioVoice: "Google.de-DE-Neural2-A"),
        LanguageOption(code: "ar-SA", label: "Arabic", nativeName: "العربية", shortTag: "AR", twilioVoice: "Google.ar-XA-Wavenet-A"),
        LanguageOption(code: "ja-JP", label: "Japanese", nativeName: "日本語", shortTag: "JA", twilioVoice: "Google.ja-JP-Neural2-B")
    ]

    static func find(_ code: String) -> LanguageOption {
        all.first(where: { $0.code.lowercased() == code.lowercased() }) ?? all[0]
    }

    /// Best AVSpeechSynthesisVoice BCP-47 tag (Hinglish uses Indian English or Hindi voice)
    var speechLocale: String {
        code == "hi-Latn" ? "en-IN" : code
    }
}

// MARK: - Task / Channel Models

enum TaskChannel: String, Codable, CaseIterable, Identifiable {
    case call
    case whatsapp
    case callThenWhatsApp = "call_then_whatsapp"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .call: return "Phone Call"
        case .whatsapp: return "WhatsApp"
        case .callThenWhatsApp: return "Call + WA"
        }
    }

    var systemImage: String {
        switch self {
        case .call: return "phone.fill"
        case .whatsapp: return "message.fill"
        case .callThenWhatsApp: return "phone.badge.plus.fill"
        }
    }
}

enum TaskExecutionMode: String, Codable, CaseIterable, Identifiable {
    case onDeviceFree = "on_device_free"
    case cloudRelay = "cloud_relay"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .onDeviceFree: return "iPhone Free"
        case .cloudRelay: return "Cloud Auto"
        }
    }
}

enum ScheduledTaskStatus: String, Codable {
    case scheduled
    case ringing
    case completed
    case missed
    case failed
    case cancelled

    var label: String {
        rawValue.capitalized
    }
}

struct ContactRecipient: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var name: String
    var phone: String

    var normalizedPhone: String {
        let allowed = Set("+0123456789")
        return String(phone.filter { allowed.contains($0) })
    }

    var whatsappDigits: String {
        normalizedPhone.filter { $0.isNumber }
    }
}

struct ScheduledTask: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var relayTaskId: String?
    var title: String
    var instruction: String
    var script: String
    var whatsappMessage: String
    var recipients: [ContactRecipient]
    var languageCode: String
    var channel: TaskChannel
    var mode: TaskExecutionMode
    var scheduledFor: Date
    var discloseAI: Bool = true
    var sendFollowUpOnWhatsApp: Bool = true
    var status: ScheduledTaskStatus = .scheduled
    var lastError: String?
    var createdAt: Date = Date()

    var language: LanguageOption { LanguageOption.find(languageCode) }
    var isUpcoming: Bool { status == .scheduled && scheduledFor >= Date().addingTimeInterval(-3600) }
}

// MARK: - Call Records & Transcripts

enum TranscriptSpeaker: String, Codable {
    case assistant
    case recipient
    case whisper
    case system

    var displayName: String {
        switch self {
        case .assistant: return "Mitra"
        case .recipient: return "Contact"
        case .whisper: return "Whisper (You)"
        case .system: return "System"
        }
    }
}

struct TranscriptLine: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var speaker: TranscriptSpeaker
    var text: String
    var timestamp: Date = Date()
}

struct CallRecord: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var taskId: UUID?
    var recipientName: String
    var recipientPhone: String
    var languageCode: String
    var startedAt: Date = Date()
    var durationSeconds: Int = 0
    var mode: TaskExecutionMode
    var outcome: String
    var summary: String
    var nextStep: String
    var transcript: [TranscriptLine] = []
    var followUpSent: Bool = false

    var language: LanguageOption { LanguageOption.find(languageCode) }
}

// MARK: - WhatsApp Models

enum WhatsAppConnectionState: String, Codable {
    case disconnected
    case qrReady = "qr_ready"
    case connecting
    case connected
    case error

    var label: String {
        switch self {
        case .disconnected: return "Not Linked"
        case .qrReady: return "Scan QR Code"
        case .connecting: return "Connecting..."
        case .connected: return "Linked"
        case .error: return "Error"
        }
    }
}

struct WhatsAppLogItem: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var direction: String // "outbound" | "inbound" | "auto_reply"
    var contactName: String
    var phone: String
    var text: String
    var isVoiceNote: Bool = false
    var languageCode: String = "en-IN"
    var timestamp: Date = Date()
    var status: String = "sent"
}

struct AwaySettings: Codable, Hashable {
    var enabled: Bool = false
    var customStatus: String = "I am currently away in a meeting. Please leave your message or confirm if you can join at Starbucks at 6pm."
    var defaultLanguageCode: String = "en-IN"
    var discloseAI: Bool = true
    var replyToGroups: Bool = false
    var allowedNumbersCSV: String = ""
    var blockedNumbersCSV: String = ""
}

// MARK: - App Settings

struct AppSettings: Codable, Hashable {
    var ownerName: String = "Ankit Gupta"
    var verifiedCallerID: String = ""
    var defaultCountryCode: String = "+91"
    var defaultLanguageCode: String = "en-IN"
    var ttsVoiceIdentifier: String = ""
    var ttsRate: Float = 0.50
    var ttsPitch: Float = 1.02
    var geminiModel: String = "gemini-2.5-flash"
    var geminiLiveModel: String = "gemini-live-1"
    var geminiLiveVoice: String = "Aoede"
    var relayBaseURL: String = ""
    var preferCloudRelay: Bool = false
    var discloseAIByDefault: Bool = true
    var away: AwaySettings = AwaySettings()
    var hasSeenOnboardingBanner: Bool = false

    static let defaultLiveVoices = ["Aoede", "Puck", "Charon", "Kore", "Fenrir", "Leda"]
}

// MARK: - Parsed Draft

struct ParsedCallDraft: Equatable {
    var title: String
    var recipientNames: [String]
    var scheduledDate: Date
    var languageCode: String
    var coreMessage: String
    var channel: TaskChannel
    var script: String
    var whatsappMessage: String
}
