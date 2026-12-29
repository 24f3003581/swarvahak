import Foundation

final class GeminiService {

    static func isConfigured(_ apiKey: String) -> Bool {
        !apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    static func parseAndDraft(
        instruction: String,
        ownerName: String,
        defaultLanguageCode: String,
        discloseAI: Bool,
        apiKey: String,
        model: String
    ) async -> ParsedCallDraft {
        let fallback = SmartParser.parseOffline(
            instruction: instruction,
            ownerName: ownerName,
            defaultLanguageCode: defaultLanguageCode
        )
        guard isConfigured(apiKey) else { return fallback }

        let nowISO = ISO8601DateFormatter().string(from: Date())
        let tz = TimeZone.current.identifier
        let prompt = """
        You are Mitra Personal, an AI call & WhatsApp scheduling parser for \(ownerName).
        Current local time: \(nowISO) (timezone: \(tz)).
        Default language code: \(defaultLanguageCode).
        User instruction: "\(instruction)"

        Return ONLY valid JSON with these exact keys:
        {
          "title": "short 3-5 word task title",
          "recipientNames": ["Name1"],
          "scheduledISO": "ISO8601 timestamp with timezone offset when to place the call/message",
          "languageCode": "BCP-47 code such as en-IN, hi-IN, hi-Latn, ta-IN, te-IN, mr-IN, bn-IN, es-ES, fr-FR",
          "coreMessage": "concise message content in English",
          "channel": "call" | "whatsapp" | "call_then_whatsapp",
          "script": "natural polite phone call script in the target language. \(discloseAI ? "Begin by introducing yourself as \(ownerName)'s AI call assistant." : "Keep it polite.") End by asking for their response.",
          "whatsappMessage": "concise polite WhatsApp message in the target language"
        }
        """

        guard let text = try? await generateText(prompt: prompt, apiKey: apiKey, model: model, expectJSON: true),
              let data = extractJSON(text).data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return fallback
        }

        let isoParser = ISO8601DateFormatter()
        isoParser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let isoBasic = ISO8601DateFormatter()

        let parsedDate: Date
        if let rawISO = obj["scheduledISO"] as? String {
            parsedDate = isoParser.date(from: rawISO) ?? isoBasic.date(from: rawISO) ?? fallback.scheduledDate
        } else {
            parsedDate = fallback.scheduledDate
        }

        let channelRaw = (obj["channel"] as? String) ?? fallback.channel.rawValue
        let channel = TaskChannel(rawValue: channelRaw) ?? fallback.channel

        return ParsedCallDraft(
            title: (obj["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? fallback.title,
            recipientNames: (obj["recipientNames"] as? [String]) ?? fallback.recipientNames,
            scheduledDate: parsedDate,
            languageCode: (obj["languageCode"] as? String) ?? fallback.languageCode,
            coreMessage: (obj["coreMessage"] as? String) ?? fallback.coreMessage,
            channel: channel,
            script: (obj["script"] as? String) ?? fallback.script,
            whatsappMessage: (obj["whatsappMessage"] as? String) ?? fallback.whatsappMessage
        )
    }

    static func generateCallReply(
        ownerName: String,
        recipientName: String,
        originalTask: String,
        languageCode: String,
        transcript: [TranscriptLine],
        whisperNote: String?,
        apiKey: String,
        model: String
    ) async -> String {
        let lastRecipient = transcript.last(where: { $0.speaker == .recipient })?.text ?? ""
        let offline = SmartParser.offlineAssistantReply(
            recipientSaid: lastRecipient,
            originalMessage: originalTask,
            ownerName: ownerName,
            languageCode: languageCode,
            whisperNote: whisperNote
        )
        guard isConfigured(apiKey) else { return offline }

        let history = transcript.suffix(8).map { "\($0.speaker.displayName): \($0.text)" }.joined(separator: "\n")
        let lang = LanguageOption.find(languageCode)
        let whisperClause = (whisperNote?.isEmpty == false)
            ? "\nURGENT private instruction from \(ownerName) (whisper): \(whisperNote!)\nIncorporate it naturally."
            : ""

        let prompt = """
        You are \(ownerName)'s polite AI phone assistant speaking with \(recipientName) in \(lang.label) (\(lang.code)).
        Original goal: \(originalTask)\(whisperClause)
        Conversation so far:
        \(history)

        Reply in 1-2 short natural spoken sentences in \(lang.label) only. No markdown, no quotes, no speaker prefix.
        """

        if let reply = try? await generateText(prompt: prompt, apiKey: apiKey, model: model, expectJSON: false),
           !reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return reply.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return offline
    }

    static func summarizeCall(
        ownerName: String,
        recipientName: String,
        transcript: [TranscriptLine],
        apiKey: String,
        model: String
    ) async -> (summary: String, outcome: String, nextStep: String) {
        let recipientLines = transcript.filter { $0.speaker == .recipient }.map(\.text)
        let defaultSummary = recipientLines.isEmpty
            ? "Delivered message to \(recipientName). Awaiting response."
            : "\(recipientName) responded: \"\(recipientLines.joined(separator: " "))\""
        let defaultOutcome = recipientLines.isEmpty ? "Message Delivered" : "Response Captured"
        let defaultNext = "Send confirmation note on WhatsApp."

        guard isConfigured(apiKey), !transcript.isEmpty else {
            return (defaultSummary, defaultOutcome, defaultNext)
        }

        let history = transcript.map { "\($0.speaker.displayName): \($0.text)" }.joined(separator: "\n")
        let prompt = """
        Summarize this short AI assistant phone call for \(ownerName) in JSON only:
        \(history)
        Return JSON:
        { "outcome": "2-3 words", "summary": "1-2 concise sentences", "nextStep": "1 short actionable next step" }
        """

        guard let text = try? await generateText(prompt: prompt, apiKey: apiKey, model: model, expectJSON: true),
              let data = extractJSON(text).data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return (defaultSummary, defaultOutcome, defaultNext)
        }
        return (
            (obj["summary"] as? String) ?? defaultSummary,
            (obj["outcome"] as? String) ?? defaultOutcome,
            (obj["nextStep"] as? String) ?? defaultNext
        )
    }

    static func generateText(prompt: String, apiKey: String, model: String, expectJSON: Bool) async throws -> String {
        let cleanModel = model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "gemini-2.5-flash" : model
        guard let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models/\(cleanModel):generateContent?key=\(apiKey)") else {
            throw URLError(.badURL)
        }

        var genConfig: [String: Any] = ["temperature": 0.4, "maxOutputTokens": 600]
        if expectJSON {
            genConfig["responseMimeType"] = "application/json"
        }

        let body: [String: Any] = [
            "contents": [["parts": [["text": prompt]]]],
            "generationConfig": genConfig
        ]

        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 20
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, resp) = try await URLSession.shared.data(for: req)
        guard let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            let errText = String(data: data, encoding: .utf8) ?? "Gemini HTTP error"
            throw NSError(domain: "GeminiService", code: (resp as? HTTPURLResponse)?.statusCode ?? -1, userInfo: [NSLocalizedDescriptionKey: errText])
        }

        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let candidates = json["candidates"] as? [[String: Any]],
              let first = candidates.first,
              let content = first["content"] as? [String: Any],
              let parts = content["parts"] as? [[String: Any]],
              let text = parts.first?["text"] as? String else {
            return ""
        }
        return text
    }

    static func liveWebSocketURL(apiKey: String) -> URL? {
        let encoded = apiKey.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? apiKey
        return URL(string: "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=\(encoded)")
    }

    private static func extractJSON(_ raw: String) -> String {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.hasPrefix("```") {
            s = s.replacingOccurrences(of: "```json", with: "")
                 .replacingOccurrences(of: "```", with: "")
                 .trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let start = s.firstIndex(of: "{"), let end = s.lastIndex(of: "}") {
            return String(s[start...end])
        }
        return s
    }
}
