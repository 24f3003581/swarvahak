import Foundation
import AVFoundation
import Speech

@MainActor
final class SpeechService: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    @Published var isSpeaking: Bool = false
    @Published var isListening: Bool = false
    @Published var liveDictation: String = ""
    @Published var speechError: String?

    private let synthesizer = AVSpeechSynthesizer()
    private var audioEngine = AVAudioEngine()
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var onSpeakFinished: (() -> Void)?

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    /// Normalizes spoken text so on-device TTS pronounces "AI" cleanly instead of slurring "'s AI" into "HI".
    static func toSpeechText(_ text: String, languageCode: String) -> String {
        var out = text
            .replacingOccurrences(of: #"\b(\d{1,2})\s*pm\b"#, with: "$1 PM", options: [.regularExpression, .caseInsensitive])
            .replacingOccurrences(of: #"\b(\d{1,2})\s*am\b"#, with: "$1 AM", options: [.regularExpression, .caseInsensitive])
        if languageCode == "hi-IN" {
            out = out.replacingOccurrences(of: #"\bAI\b"#, with: "ए आई", options: .regularExpression)
        } else if languageCode == "es-ES" {
            out = out.replacingOccurrences(of: #"\bIA\b"#, with: "I. A.", options: .regularExpression)
        } else {
            out = out
                .replacingOccurrences(of: #"'s\s+AI\b"#, with: "'s, A. I.", options: .regularExpression)
                .replacingOccurrences(of: #"\bAI\b"#, with: "A. I.", options: .regularExpression)
        }
        return out
    }

    static func availableVoices(for languageCode: String) -> [AVSpeechSynthesisVoice] {
        let target = LanguageOption.find(languageCode).speechLocale
        let prefix = String(target.prefix(2))
        let all = AVSpeechSynthesisVoice.speechVoices()
        func rank(_ v: AVSpeechSynthesisVoice) -> Int {
            var score = v.quality.rawValue * 100
            let lower = v.name.lowercased()
            if ["tara", "isha", "samantha", "karen", "daniel", "moira", "serena"].contains(where: { lower.contains($0) }) {
                score += 20
            }
            if v.quality == .default && (lower.hasPrefix("aman") || lower.hasPrefix("rishi")) {
                score -= 25
            }
            return score
        }
        let exact = all.filter { $0.language.lowercased() == target.lowercased() }
        if !exact.isEmpty {
            return exact.sorted { rank($0) > rank($1) }
        }
        return all.filter { $0.language.lowercased().hasPrefix(prefix.lowercased()) }
            .sorted { rank($0) > rank($1) }
    }

    func speak(
        _ text: String,
        languageCode: String,
        voiceIdentifier: String = "",
        rate: Float = 0.50,
        pitch: Float = 1.02,
        completion: (() -> Void)? = nil
    ) {
        stopSpeaking()
        onSpeakFinished = completion

        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        try? session.setActive(true)

        let utterance = AVSpeechUtterance(string: Self.toSpeechText(text, languageCode: languageCode))
        if !voiceIdentifier.isEmpty, let custom = AVSpeechSynthesisVoice(identifier: voiceIdentifier) {
            utterance.voice = custom
        } else if let best = Self.availableVoices(for: languageCode).first {
            utterance.voice = best
        } else {
            utterance.voice = AVSpeechSynthesisVoice(language: LanguageOption.find(languageCode).speechLocale)
        }
        utterance.rate = max(AVSpeechUtteranceMinimumSpeechRate, min(rate, AVSpeechUtteranceMaximumSpeechRate))
        utterance.pitchMultiplier = max(0.75, min(pitch, 1.35))
        utterance.preUtteranceDelay = 0.05

        isSpeaking = true
        synthesizer.speak(utterance)
    }

    func stopSpeaking() {
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        isSpeaking = false
        onSpeakFinished = nil
    }

    /// Exports free iOS TTS speech directly into a shareable audio note file (.caf) for WhatsApp / Shortcuts
    func exportAudioNote(
        text: String,
        languageCode: String,
        voiceIdentifier: String = "",
        rate: Float = 0.50
    ) async -> URL? {
        let outURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("mitra_note_\(Int(Date().timeIntervalSince1970)).caf")
        try? FileManager.default.removeItem(at: outURL)

        let utterance = AVSpeechUtterance(string: Self.toSpeechText(text, languageCode: languageCode))
        if !voiceIdentifier.isEmpty, let custom = AVSpeechSynthesisVoice(identifier: voiceIdentifier) {
            utterance.voice = custom
        } else if let best = Self.availableVoices(for: languageCode).first {
            utterance.voice = best
        } else {
            utterance.voice = AVSpeechSynthesisVoice(language: LanguageOption.find(languageCode).speechLocale)
        }
        utterance.rate = rate

        return await withCheckedContinuation { continuation in
            var audioFile: AVAudioFile?
            var didFinish = false

            synthesizer.write(utterance) { buffer in
                guard let pcmBuffer = buffer as? AVAudioPCMBuffer else { return }
                if pcmBuffer.frameLength == 0 {
                    if !didFinish {
                        didFinish = true
                        audioFile = nil
                        continuation.resume(returning: FileManager.default.fileExists(atPath: outURL.path) ? outURL : nil)
                    }
                    return
                }
                do {
                    if audioFile == nil {
                        audioFile = try AVAudioFile(
                            forWriting: outURL,
                            settings: pcmBuffer.format.settings,
                            commonFormat: pcmBuffer.format.commonFormat,
                            interleaved: pcmBuffer.format.isInterleaved
                        )
                    }
                    try audioFile?.write(from: pcmBuffer)
                } catch {
                    if !didFinish {
                        didFinish = true
                        continuation.resume(returning: nil)
                    }
                }
            }
        }
    }

    func startListening(languageCode: String, onUpdate: @escaping (String) -> Void) {
        stopListening()
        speechError = nil
        liveDictation = ""

        SFSpeechRecognizer.requestAuthorization { [weak self] authStatus in
            Task { @MainActor in
                guard let self else { return }
                guard authStatus == .authorized else {
                    self.speechError = "Enable Speech Recognition permission in iOS Settings to dictate."
                    return
                }
                AVAudioApplication.requestRecordPermission { granted in
                    Task { @MainActor in
                        guard granted else {
                            self.speechError = "Enable Microphone permission in iOS Settings."
                            return
                        }
                        self.beginRecognition(languageCode: languageCode, onUpdate: onUpdate)
                    }
                }
            }
        }
    }

    private func beginRecognition(languageCode: String, onUpdate: @escaping (String) -> Void) {
        let locale = Locale(identifier: LanguageOption.find(languageCode).speechLocale)
        guard let recognizer = SFSpeechRecognizer(locale: locale) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-IN")) else {
            speechError = "Speech recognizer unavailable on this device."
            return
        }

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)

            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = true
            self.recognitionRequest = request

            let inputNode = audioEngine.inputNode
            inputNode.removeTap(onBus: 0)
            let recordingFormat = inputNode.outputFormat(forBus: 0)
            guard recordingFormat.sampleRate > 0, recordingFormat.channelCount > 0 else {
                speechError = "Microphone input is unavailable right now. Type your command instead."
                stopListening()
                return
            }
            inputNode.installTap(onBus: 0, bufferSize: 1024, format: recordingFormat) { [weak self] buffer, _ in
                self?.recognitionRequest?.append(buffer)
            }

            audioEngine.prepare()
            try audioEngine.start()
            isListening = true

            recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                Task { @MainActor in
                    guard let self else { return }
                    if let result {
                        let text = result.bestTranscription.formattedString
                        self.liveDictation = text
                        onUpdate(text)
                    }
                    if error != nil || result?.isFinal == true {
                        self.stopListening()
                    }
                }
            }
        } catch {
            speechError = "Could not start microphone: \(error.localizedDescription)"
            stopListening()
        }
    }

    func stopListening() {
        if audioEngine.isRunning {
            audioEngine.stop()
            audioEngine.inputNode.removeTap(onBus: 0)
        }
        recognitionRequest?.endAudio()
        recognitionRequest = nil
        recognitionTask?.cancel()
        recognitionTask = nil
        isListening = false
    }

    // MARK: AVSpeechSynthesizerDelegate

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.isSpeaking = false
            let cb = self.onSpeakFinished
            self.onSpeakFinished = nil
            cb?()
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.isSpeaking = false
            self.onSpeakFinished = nil
        }
    }
}
