import SwiftUI

struct GeminiLiveView: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @StateObject private var session = GeminiLiveSession()

    @State private var selectedLanguageCode: String = "en-IN"
    @State private var promptDraft: String = ""
    @State private var scenarioText: String = "Act as Ankit Gupta's warm, natural AI call assistant. Tell the caller about the Starbucks meeting at 6pm onwards and ask for confirmation."

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                VStack(spacing: 8) {
                    ZStack {
                        Circle()
                            .fill(MitraTheme.orbGradient)
                            .frame(width: session.isModelSpeaking ? 132 : 98, height: session.isModelSpeaking ? 132 : 98)
                            .animation(.easeInOut(duration: 0.6), value: session.isModelSpeaking)
                        Circle()
                            .fill(session.isConnected ? MitraTheme.emerald : MitraTheme.elevated)
                            .frame(width: 72, height: 72)
                        Image(systemName: session.isConnected ? "waveform" : "sparkles")
                            .font(.title2.weight(.bold))
                            .foregroundStyle(session.isConnected ? .white : MitraTheme.emerald)
                    }

                    Text(session.statusText)
                        .font(.subheadline.weight(.semibold))
                    Text("Model: \(appState.settings.geminiLiveModel) • Voice: \(appState.settings.geminiLiveVoice)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                .padding(.top, 8)

                if let err = session.errorMessage {
                    Text(err)
                        .font(.caption)
                        .foregroundStyle(MitraTheme.coral)
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(MitraTheme.coral.opacity(0.10))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                if !appState.hasGeminiKey {
                    VStack(spacing: 8) {
                        Label("Add a Free Gemini API Key", systemImage: "key.fill")
                            .font(.subheadline.weight(.semibold))
                        Text("Get a free key from Google AI Studio and paste it in Settings → Gemini AI to talk live in Hindi, Hinglish, English, or 70+ languages directly from your iPhone (no Mac needed).")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                    .mitraCard()
                }

                Picker("Language", selection: $selectedLanguageCode) {
                    ForEach(LanguageOption.all) { lang in
                        Text(lang.label).tag(lang.code)
                    }
                }
                .pickerStyle(.menu)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(MitraTheme.surface)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 8) {
                        if session.lines.isEmpty {
                            TextField("System persona / call brief", text: $scenarioText, axis: .vertical)
                                .font(.caption)
                                .padding(12)
                                .background(MitraTheme.surface)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        } else {
                            ForEach(session.lines) { line in
                                HStack(alignment: .top, spacing: 8) {
                                    Text(line.speaker == .assistant ? "AI" : "You")
                                        .font(.caption2.weight(.bold))
                                        .foregroundStyle(line.speaker == .assistant ? MitraTheme.emerald : MitraTheme.slateBlue)
                                        .frame(width: 28, alignment: .leading)
                                    Text(line.text)
                                        .font(.subheadline)
                                }
                                .padding(10)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(MitraTheme.surface)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
                        }
                    }
                }

                if session.isConnected {
                    HStack(spacing: 8) {
                        TextField("Send text turn...", text: $promptDraft)
                            .textFieldStyle(.roundedBorder)
                        Button("Send") {
                            let msg = promptDraft
                            promptDraft = ""
                            session.sendTextMessage(msg)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(MitraTheme.emerald)
                    }
                }

                HStack(spacing: 12) {
                    if session.isConnected {
                        Button {
                            session.toggleMute()
                        } label: {
                            Label(session.isMuted ? "Unmute" : "Mute", systemImage: session.isMuted ? "mic.slash.fill" : "mic.fill")
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 13)
                                .background(MitraTheme.elevated)
                                .foregroundStyle(.primary)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }

                        Button {
                            session.disconnect()
                        } label: {
                            Label("End Live", systemImage: "stop.fill")
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 13)
                                .background(MitraTheme.coral)
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                    } else {
                        Button {
                            let lang = LanguageOption.find(selectedLanguageCode)
                            let instruction = "You are speaking in \(lang.label) (\(lang.code)). \(scenarioText)"
                            session.connect(
                                apiKey: appState.geminiAPIKey,
                                model: appState.settings.geminiLiveModel,
                                voiceName: appState.settings.geminiLiveVoice,
                                systemInstruction: instruction,
                                initialPrompt: "Please greet and deliver the brief politely in one short spoken turn."
                            )
                        } label: {
                            Label(session.isConnecting ? "Connecting..." : "Start Gemini Live Voice", systemImage: "waveform")
                                .fontWeight(.semibold)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(MitraTheme.emerald)
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .disabled(session.isConnecting)
                    }
                }
            }
            .padding(16)
            .background(MitraTheme.canvas)
            .navigationTitle("Gemini Live Studio")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        session.disconnect()
                        dismiss()
                    }
                }
            }
            .onAppear {
                selectedLanguageCode = appState.settings.defaultLanguageCode
            }
            .onDisappear {
                session.disconnect()
            }
        }
    }
}
