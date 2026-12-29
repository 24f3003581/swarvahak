import Foundation
import AVFoundation

@MainActor
final class GeminiLiveSession: ObservableObject {
    @Published var isConnected: Bool = false
    @Published var isConnecting: Bool = false
    @Published var isMuted: Bool = false
    @Published var isModelSpeaking: Bool = false
    @Published var statusText: String = "Ready to connect"
    @Published var errorMessage: String?
    @Published var lines: [TranscriptLine] = []

    private var webSocketTask: URLSessionWebSocketTask?
    private var audioEngine = AVAudioEngine()
    private var playerNode = AVAudioPlayerNode()
    private var playbackFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 24000, channels: 1, interleaved: true)!
    private var playEngineFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 24000, channels: 1, interleaved: false)!
    private var pendingChunks: Int = 0
    private var receiveTask: Task<Void, Never>?

    func connect(
        apiKey: String,
        model: String,
        voiceName: String,
        systemInstruction: String,
        initialPrompt: String? = nil
    ) {
        disconnect()
        errorMessage = nil
        lines = []

        let trimmedKey = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedKey.isEmpty else {
            errorMessage = "Add your free Gemini API key in Settings first."
            statusText = "API key missing"
            return
        }
        guard let url = GeminiService.liveWebSocketURL(apiKey: trimmedKey) else {
            errorMessage = "Invalid WebSocket URL."
            return
        }

        isConnecting = true
        statusText = "Connecting to Gemini Live..."

        let session = URLSession(configuration: .default)
        let ws = session.webSocketTask(with: url)
        self.webSocketTask = ws
        ws.resume()

        let normalizedModel = model.hasPrefix("models/") ? model : "models/\(model.isEmpty ? "gemini-live-1" : model)"
        let setupPayload: [String: Any] = [
            "setup": [
                "model": normalizedModel,
                "generationConfig": [
                    "responseModalities": ["AUDIO"],
                    "speechConfig": [
                        "voiceConfig": [
                            "prebuiltVoiceConfig": [
                                "voiceName": voiceName.isEmpty ? "Aoede" : voiceName
                            ]
                        ]
                    ]
                ],
                "systemInstruction": [
                    "parts": [["text": systemInstruction]]
                ]
            ]
        ]

        sendJSON(setupPayload)
        startReceiveLoop(initialPrompt: initialPrompt)
    }

    func sendTextMessage(_ text: String, endOfTurn: Bool = true) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, isConnected else { return }

        lines.append(TranscriptLine(speaker: .recipient, text: trimmed))
        let payload: [String: Any] = [
            "clientContent": [
                "turns": [
                    [
                        "role": "user",
                        "parts": [["text": trimmed]]
                    ]
                ],
                "turnComplete": endOfTurn
            ]
        ]
        sendJSON(payload)
    }

    func toggleMute() {
        isMuted.toggle()
        statusText = isMuted ? "Mic muted" : "Listening..."
    }

    func disconnect() {
        receiveTask?.cancel()
        receiveTask = nil

        webSocketTask?.cancel(with: .normalClosure, reason: nil)
        webSocketTask = nil

        if audioEngine.isRunning {
            audioEngine.stop()
            audioEngine.inputNode.removeTap(onBus: 0)
        }
        playerNode.stop()
        pendingChunks = 0
        isModelSpeaking = false
        isConnected = false
        isConnecting = false
        statusText = "Disconnected"
    }

    private func sendJSON(_ obj: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: obj),
              let str = String(data: data, encoding: .utf8) else { return }
        webSocketTask?.send(.string(str)) { [weak self] error in
            if let error {
                Task { @MainActor in
                    self?.errorMessage = error.localizedDescription
                }
            }
        }
    }

    private func startReceiveLoop(initialPrompt: String?) {
        receiveTask = Task { [weak self] in
            guard let self else { return }
            while !Task.isCancelled, let ws = self.webSocketTask {
                do {
                    let message = try await ws.receive()
                    switch message {
                    case .string(let text):
                        if let data = text.data(using: .utf8) {
                            self.handleServerJSON(data, initialPrompt: initialPrompt)
                        }
                    case .data(let data):
                        self.handleServerJSON(data, initialPrompt: initialPrompt)
                    @unknown default:
                        break
                    }
                } catch {
                    if !Task.isCancelled {
                        await MainActor.run {
                            self.errorMessage = "Connection closed: \(error.localizedDescription)"
                            self.disconnect()
                        }
                    }
                    break
                }
            }
        }
    }

    private func handleServerJSON(_ data: Data, initialPrompt: String?) {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }

        if obj["setupComplete"] != nil {
            isConnecting = false
            isConnected = true
            statusText = "Connected — listening"
            startAudioIO()
            if let initialPrompt, !initialPrompt.isEmpty {
                let payload: [String: Any] = [
                    "clientContent": [
                        "turns": [["role": "user", "parts": [["text": initialPrompt]]]],
                        "turnComplete": true
                    ]
                ]
                sendJSON(payload)
            }
            return
        }

        guard let serverContent = obj["serverContent"] as? [String: Any] else { return }

        if let modelTurn = serverContent["modelTurn"] as? [String: Any],
           let parts = modelTurn["parts"] as? [[String: Any]] {
            for part in parts {
                if let text = part["text"] as? String, !text.isEmpty {
                    appendAssistantText(text)
                }
                if let inlineData = part["inlineData"] as? [String: Any],
                   let mime = inlineData["mimeType"] as? String,
                   mime.contains("audio/pcm"),
                   let b64 = inlineData["data"] as? String,
                   let pcmData = Data(base64Encoded: b64) {
                    schedulePCMPlayback(pcmData)
                }
            }
        }

        if let outputTranscription = serverContent["outputTranscription"] as? [String: Any],
           let text = outputTranscription["text"] as? String, !text.isEmpty {
            appendAssistantText(text)
        }

        if let inputTranscription = serverContent["inputTranscription"] as? [String: Any],
           let text = inputTranscription["text"] as? String, !text.isEmpty {
            lines.append(TranscriptLine(speaker: .recipient, text: text))
        }

        if (serverContent["interrupted"] as? Bool) == true {
            playerNode.stop()
            playerNode.play()
            pendingChunks = 0
            isModelSpeaking = false
        }
    }

    private func appendAssistantText(_ chunk: String) {
        if let last = lines.last, last.speaker == .assistant,
           Date().timeIntervalSince(last.timestamp) < 3.0 {
            lines[lines.count - 1].text += chunk
        } else {
            lines.append(TranscriptLine(speaker: .assistant, text: chunk))
        }
    }

    private func startAudioIO() {
        AVAudioApplication.requestRecordPermission { [weak self] granted in
            Task { @MainActor in
                guard let self else { return }
                guard granted else {
                    self.statusText = "Connected (text only — mic denied)"
                    return
                }
                self.configureAudioEngine()
            }
        }
    }

    private func configureAudioEngine() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
            try session.setActive(true)

            audioEngine = AVAudioEngine()
            playerNode = AVAudioPlayerNode()
            audioEngine.attach(playerNode)
            audioEngine.connect(playerNode, to: audioEngine.mainMixerNode, format: playEngineFormat)

            let inputNode = audioEngine.inputNode
            let inputFormat = inputNode.outputFormat(forBus: 0)
            guard inputFormat.sampleRate > 0 else {
                statusText = "Connected (text mode — no simulator mic)"
                return
            }

            let targetFormat = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
            let converter = AVAudioConverter(from: inputFormat, to: targetFormat)

            inputNode.installTap(onBus: 0, bufferSize: 1600, format: inputFormat) { [weak self] buffer, _ in
                guard let self, !self.isMuted, let converter else { return }
                let ratio = targetFormat.sampleRate / inputFormat.sampleRate
                let outFrames = max(1, AVAudioFrameCount(Double(buffer.frameLength) * ratio))
                guard let outBuffer = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: outFrames) else { return }

                var consumed = false
                var convError: NSError?
                converter.convert(to: outBuffer, error: &convError) { _, outStatus in
                    if consumed {
                        outStatus.pointee = .noDataNow
                        return nil
                    }
                    consumed = true
                    outStatus.pointee = .haveData
                    return buffer
                }

                if convError == nil, outBuffer.frameLength > 0, let ptr = outBuffer.int16ChannelData?[0] {
                    let byteCount = Int(outBuffer.frameLength) * 2
                    let rawData = Data(bytes: ptr, count: byteCount)
                    let b64 = rawData.base64EncodedString()
                    let payload: [String: Any] = [
                        "realtimeInput": [
                            "mediaChunks": [
                                [
                                    "mimeType": "audio/pcm;rate=16000",
                                    "data": b64
                                ]
                            ]
                        ]
                    ]
                    Task { @MainActor in
                        self.sendJSON(payload)
                    }
                }
            }

            audioEngine.prepare()
            try audioEngine.start()
            playerNode.play()
        } catch {
            statusText = "Connected (audio unavailable: \(error.localizedDescription))"
        }
    }

    private func schedulePCMPlayback(_ pcmData: Data) {
        let sampleCount = pcmData.count / 2
        guard sampleCount > 0,
              let floatBuffer = AVAudioPCMBuffer(pcmFormat: playEngineFormat, frameCapacity: AVAudioFrameCount(sampleCount)),
              let outSamples = floatBuffer.floatChannelData?[0] else { return }
        floatBuffer.frameLength = AVAudioFrameCount(sampleCount)

        pcmData.withUnsafeBytes { raw in
            let int16Ptr = raw.bindMemory(to: Int16.self)
            for i in 0..<sampleCount {
                outSamples[i] = Float(int16Ptr[i]) / 32768.0
            }
        }

        if !audioEngine.isRunning {
            try? audioEngine.start()
        }
        if !playerNode.isPlaying {
            playerNode.play()
        }
        pendingChunks += 1
        isModelSpeaking = true
        playerNode.scheduleBuffer(floatBuffer) { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                self.pendingChunks = max(0, self.pendingChunks - 1)
                if self.pendingChunks == 0 {
                    self.isModelSpeaking = false
                }
            }
        }
    }
}
