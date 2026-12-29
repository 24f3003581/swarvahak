import SwiftUI

struct LiveCallView: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss

    let task: ScheduledTask

    @State private var transcript: [TranscriptLine] = []
    @State private var responderInput: String = ""
    @State private var whisperInput: String = ""
    @State private var pendingWhisper: String?
    @State private var isThinking: Bool = false
    @State private var pulse: Bool = false
    @State private var startedAt: Date = Date()
    @State private var elapsedSeconds: Int = 0
    @State private var timer: Timer?
    @State private var finishedSummary: (summary: String, outcome: String, nextStep: String)?
    @State private var isMuted: Bool = false

    private var recipient: ContactRecipient {
        task.recipients.first ?? ContactRecipient(name: "Contact", phone: "")
    }

    private let sampleReplies = [
        "Yes, I will come to Starbucks at 6pm.",
        "I might be 15 minutes late, is 6:15pm okay?",
        "Sorry, I'm busy today. Can we meet tomorrow?"
    ]

    var body: some View {
        NavigationStack {
            ZStack {
                Color(red: 0.04, green: 0.08, blue: 0.07)
                    .ignoresSafeArea()

                VStack(spacing: 14) {
                    headerStatus
                    voiceOrb
                    transcriptStream
                    if let summary = finishedSummary {
                        summaryCard(summary)
                    } else {
                        controlsArea
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .preferredColorScheme(.dark)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    StatusPill(
                        task.mode == .cloudRelay ? "Cloud Monitor" : "Local Simulator (Free TTS)",
                        icon: task.mode == .cloudRelay ? "antenna.radiowaves.left.and.right" : "speaker.wave.2.fill",
                        color: MitraTheme.emeraldBright
                    )
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Close") {
                        cleanup()
                        dismiss()
                    }
                    .foregroundStyle(.white)
                }
            }
            .onAppear {
                startSession()
            }
            .onDisappear {
                cleanup()
            }
        }
    }

    private var headerStatus: some View {
        VStack(spacing: 4) {
            Text(recipient.name)
                .font(.title2.weight(.bold))
                .foregroundStyle(.white)
            HStack(spacing: 8) {
                Text(task.language.label)
                Text("•")
                Text(formatDuration(elapsedSeconds))
                    .monospacedDigit()
            }
            .font(.caption)
            .foregroundStyle(.white.opacity(0.68))
        }
        .padding(.top, 6)
    }

    private var voiceOrb: some View {
        ZStack {
            Circle()
                .fill(MitraTheme.orbGradient)
                .frame(width: pulse ? 148 : 116, height: pulse ? 148 : 116)
                .animation(
                    appState.speech.isSpeaking || isThinking
                        ? .easeInOut(duration: 0.9).repeatForever(autoreverses: true)
                        : .easeOut(duration: 0.4),
                    value: pulse
                )

            Circle()
                .fill(MitraTheme.emeraldDeep.opacity(0.92))
                .frame(width: 74, height: 74)
                .overlay(
                    Image(systemName: appState.speech.isSpeaking ? "waveform" : (isThinking ? "ellipsis" : "phone.badge.waveform.fill"))
                        .font(.title2.weight(.semibold))
                        .foregroundStyle(MitraTheme.emeraldBright)
                )
        }
        .frame(height: 120)
        .onChange(of: appState.speech.isSpeaking) { _, speaking in
            pulse = speaking
        }
    }

    private var transcriptStream: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    ForEach(transcript) { line in
                        VStack(alignment: line.speaker == .recipient ? .trailing : .leading, spacing: 3) {
                            Text(line.speaker.displayName)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(speakerColor(line.speaker))
                            Text(line.text)
                                .font(.subheadline)
                                .foregroundStyle(.white)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 9)
                                .background(bubbleColor(line.speaker))
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .frame(maxWidth: .infinity, alignment: line.speaker == .recipient ? .trailing : .leading)
                        .id(line.id)
                    }
                    if isThinking {
                        Text("Mitra is thinking...")
                            .font(.caption)
                            .foregroundStyle(MitraTheme.emeraldBright)
                            .padding(.top, 2)
                    }
                }
                .padding(12)
            }
            .background(.white.opacity(0.05))
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .onChange(of: transcript.count) { _, _ in
                if let last = transcript.last {
                    withAnimation {
                        proxy.scrollTo(last.id, anchor: .bottom)
                    }
                }
            }
        }
    }

    private var controlsArea: some View {
        VStack(spacing: 10) {
            // Quick simulated caller replies
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(sampleReplies, id: \.self) { reply in
                        Button {
                            Task { await sendRecipientTurn(reply) }
                        } label: {
                            Text(reply)
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.92))
                                .padding(.horizontal, 11)
                                .padding(.vertical, 7)
                                .background(.white.opacity(0.11))
                                .clipShape(Capsule())
                        }
                    }
                }
            }

            // Simulate recipient speech/text
            HStack(spacing: 8) {
                TextField("Simulate \(recipient.name)'s reply...", text: $responderInput)
                    .font(.subheadline)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(.white.opacity(0.10))
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                Button {
                    let text = responderInput.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !text.isEmpty else { return }
                    responderInput = ""
                    Task { await sendRecipientTurn(text) }
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.title2)
                        .foregroundStyle(MitraTheme.emeraldBright)
                }
            }

            // Mitra Whisper bar
            HStack(spacing: 8) {
                Image(systemName: "ear.fill")
                    .foregroundStyle(MitraTheme.amber)
                    .font(.caption)
                TextField("Whisper instruction to Mitra (silent)...", text: $whisperInput)
                    .font(.caption)
                    .foregroundStyle(.white)
                Button("Send") {
                    let note = whisperInput.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !note.isEmpty else { return }
                    whisperInput = ""
                    pendingWhisper = note
                    transcript.append(TranscriptLine(speaker: .whisper, text: note))
                }
                .font(.caption.weight(.bold))
                .foregroundStyle(MitraTheme.amber)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .background(MitraTheme.amber.opacity(0.14))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            // Call action bar
            HStack(spacing: 14) {
                Button {
                    isMuted.toggle()
                    if isMuted { appState.speech.stopSpeaking() }
                } label: {
                    VStack(spacing: 4) {
                        Image(systemName: isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                            .font(.headline)
                        Text(isMuted ? "Muted" : "Voice On")
                            .font(.caption2)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(.white.opacity(0.10))
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                if !recipient.phone.isEmpty {
                    Button {
                        appState.openNativeCall(phone: recipient.normalizedPhone)
                    } label: {
                        VStack(spacing: 4) {
                            Image(systemName: "person.wave.2.fill")
                                .font(.headline)
                            Text("Take Over")
                                .font(.caption2)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(MitraTheme.slateBlue.opacity(0.28))
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }

                Button {
                    Task { await endCallAndSummarize() }
                } label: {
                    VStack(spacing: 4) {
                        Image(systemName: "phone.down.fill")
                            .font(.headline)
                        Text("End & Save")
                            .font(.caption2)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(MitraTheme.coral)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
            }
        }
    }

    private func summaryCard(_ s: (summary: String, outcome: String, nextStep: String)) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Call Summary Saved", systemImage: "checkmark.seal.fill")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(MitraTheme.emeraldBright)
                Spacer()
                StatusPill(s.outcome, color: MitraTheme.emeraldBright)
            }
            Text(s.summary)
                .font(.subheadline)
                .foregroundStyle(.white)
            Text("Next: \(s.nextStep)")
                .font(.caption)
                .foregroundStyle(.white.opacity(0.72))

            HStack(spacing: 10) {
                Button {
                    Task {
                        await appState.sendWhatsAppViaRelayOrFallback(
                            phone: recipient.normalizedPhone,
                            name: recipient.name,
                            message: "Hi \(recipient.name), quick follow-up from \(appState.settings.ownerName)'s call: \(s.summary)",
                            languageCode: task.languageCode
                        )
                    }
                } label: {
                    Label("WhatsApp Follow-up", systemImage: "message.fill")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(MitraTheme.whatsappGreen)
                        .foregroundStyle(.black)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                Button("Done") {
                    cleanup()
                    dismiss()
                }
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 18)
                .padding(.vertical, 12)
                .background(.white.opacity(0.14))
                .foregroundStyle(.white)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
        .padding(14)
        .background(.white.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func startSession() {
        startedAt = Date()
        elapsedSeconds = 0
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
            Task { @MainActor in
                elapsedSeconds = Int(Date().timeIntervalSince(startedAt))
            }
        }
        let opener = task.script
        transcript = [TranscriptLine(speaker: .assistant, text: opener)]
        if !isMuted {
            pulse = true
            appState.speech.speak(
                opener,
                languageCode: task.languageCode,
                voiceIdentifier: appState.settings.ttsVoiceIdentifier,
                rate: appState.settings.ttsRate,
                pitch: appState.settings.ttsPitch
            )
        }
    }

    private func sendRecipientTurn(_ text: String) async {
        transcript.append(TranscriptLine(speaker: .recipient, text: text))
        isThinking = true
        let whisper = pendingWhisper
        pendingWhisper = nil

        let reply = await GeminiService.generateCallReply(
            ownerName: appState.settings.ownerName,
            recipientName: recipient.name,
            originalTask: task.instruction.isEmpty ? task.script : task.instruction,
            languageCode: task.languageCode,
            transcript: transcript,
            whisperNote: whisper,
            apiKey: appState.geminiAPIKey,
            model: appState.settings.geminiModel
        )
        isThinking = false
        transcript.append(TranscriptLine(speaker: .assistant, text: reply))

        if !isMuted {
            appState.speech.speak(
                reply,
                languageCode: task.languageCode,
                voiceIdentifier: appState.settings.ttsVoiceIdentifier,
                rate: appState.settings.ttsRate,
                pitch: appState.settings.ttsPitch
            )
        }
    }

    private func endCallAndSummarize() async {
        appState.speech.stopSpeaking()
        timer?.invalidate()
        timer = nil
        isThinking = true

        let summary = await GeminiService.summarizeCall(
            ownerName: appState.settings.ownerName,
            recipientName: recipient.name,
            transcript: transcript,
            apiKey: appState.geminiAPIKey,
            model: appState.settings.geminiModel
        )
        isThinking = false
        finishedSummary = summary

        let record = CallRecord(
            taskId: task.id,
            recipientName: recipient.name,
            recipientPhone: recipient.normalizedPhone,
            languageCode: task.languageCode,
            startedAt: startedAt,
            durationSeconds: max(elapsedSeconds, 1),
            mode: task.mode,
            outcome: summary.outcome,
            summary: summary.summary,
            nextStep: summary.nextStep,
            transcript: transcript,
            followUpSent: false
        )
        appState.addCallRecord(record)
    }

    private func cleanup() {
        appState.speech.stopSpeaking()
        timer?.invalidate()
        timer = nil
    }

    private func speakerColor(_ s: TranscriptSpeaker) -> Color {
        switch s {
        case .assistant: return MitraTheme.emeraldBright
        case .recipient: return .white.opacity(0.75)
        case .whisper: return MitraTheme.amber
        case .system: return .secondary
        }
    }

    private func bubbleColor(_ s: TranscriptSpeaker) -> Color {
        switch s {
        case .assistant: return MitraTheme.emerald.opacity(0.28)
        case .recipient: return .white.opacity(0.14)
        case .whisper: return MitraTheme.amber.opacity(0.24)
        case .system: return .white.opacity(0.08)
        }
    }

    private func formatDuration(_ sec: Int) -> String {
        String(format: "%02d:%02d", sec / 60, sec % 60)
    }
}
