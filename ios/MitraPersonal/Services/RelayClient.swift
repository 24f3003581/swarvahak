import Foundation

struct RelayHealthResponse: Codable {
    let ok: Bool
    let telephonyProvider: String
    let whatsappState: String
    let whatsappPhone: String?
    let hasGeminiKey: Bool
    let uptimeSeconds: Double?
}

struct RelayWhatsAppStatusResponse: Codable {
    let state: String
    let qr: String?
    let phone: String?
    let lastError: String?
}

struct RelayTaskResponse: Codable {
    let id: String
    let status: String
}

final class RelayClient {
    let baseURL: String
    let token: String

    init(baseURL: String, token: String) {
        self.baseURL = baseURL
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        self.token = token.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var isConfigured: Bool {
        !baseURL.isEmpty && (baseURL.hasPrefix("https://") || baseURL.hasPrefix("http://"))
    }

    private func makeRequest(path: String, method: String = "GET", body: [String: Any]? = nil) throws -> URLRequest {
        guard let url = URL(string: "\(baseURL)\(path)") else {
            throw URLError(.badURL)
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 15
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !token.isEmpty {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        return req
    }

    func fetchHealth() async throws -> RelayHealthResponse {
        let req = try makeRequest(path: "/api/health")
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
        return try JSONDecoder().decode(RelayHealthResponse.self, from: data)
    }

    func scheduleTask(_ task: ScheduledTask, ownerName: String, callerID: String) async throws -> RelayTaskResponse {
        let recipientsPayload = task.recipients.map { ["name": $0.name, "phone": $0.normalizedPhone] }
        let body: [String: Any] = [
            "clientId": task.id.uuidString,
            "ownerName": ownerName,
            "callerId": callerID,
            "title": task.title,
            "instruction": task.instruction,
            "script": task.script,
            "whatsappMessage": task.whatsappMessage,
            "recipients": recipientsPayload,
            "languageCode": task.languageCode,
            "channel": task.channel.rawValue,
            "scheduledFor": ISO8601DateFormatter().string(from: task.scheduledFor),
            "discloseAI": task.discloseAI,
            "sendFollowUpOnWhatsApp": task.sendFollowUpOnWhatsApp
        ]
        let req = try makeRequest(path: "/api/tasks", method: "POST", body: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
        return try JSONDecoder().decode(RelayTaskResponse.self, from: data)
    }

    func sendWhisper(callId: String, instruction: String) async throws {
        let req = try makeRequest(path: "/api/calls/\(callId)/whisper", method: "POST", body: ["instruction": instruction])
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
    }

    func fetchWhatsAppStatus() async throws -> RelayWhatsAppStatusResponse {
        let req = try makeRequest(path: "/api/whatsapp/status")
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
        return try JSONDecoder().decode(RelayWhatsAppStatusResponse.self, from: data)
    }

    func startWhatsAppPairing() async throws -> RelayWhatsAppStatusResponse {
        let req = try makeRequest(path: "/api/whatsapp/connect", method: "POST")
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
        return try JSONDecoder().decode(RelayWhatsAppStatusResponse.self, from: data)
    }

    func logoutWhatsApp() async throws {
        let req = try makeRequest(path: "/api/whatsapp/logout", method: "POST")
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
    }

    func sendWhatsAppMessage(to phone: String, name: String, text: String, languageCode: String) async throws {
        let req = try makeRequest(
            path: "/api/whatsapp/send",
            method: "POST",
            body: ["phone": phone, "name": name, "text": text, "languageCode": languageCode]
        )
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
    }

    func syncAwaySettings(_ away: AwaySettings) async throws {
        let body: [String: Any] = [
            "enabled": away.enabled,
            "customStatus": away.customStatus,
            "defaultLanguageCode": away.defaultLanguageCode,
            "discloseAI": away.discloseAI,
            "replyToGroups": away.replyToGroups,
            "allowedNumbers": away.allowedNumbersCSV.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty },
            "blockedNumbers": away.blockedNumbersCSV.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        ]
        let req = try makeRequest(path: "/api/whatsapp/away", method: "PUT", body: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.ensureOK(resp, data: data)
    }

    private static func ensureOK(_ response: URLResponse, data: Data) throws {
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            let msg = String(data: data, encoding: .utf8) ?? "Relay request failed"
            throw NSError(domain: "RelayClient", code: (response as? HTTPURLResponse)?.statusCode ?? -1, userInfo: [NSLocalizedDescriptionKey: msg])
        }
    }
}
