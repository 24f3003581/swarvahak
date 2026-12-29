import SwiftUI
import AVFoundation

struct SettingsView: View {
    @EnvironmentObject private var appState: AppState
    @State private var geminiKeyDraft: String = ""
    @State private var relayTokenDraft: String = ""
    @State private var testingRelay: Bool = false

    private var voicesForLanguage: [AVSpeechSynthesisVoice] {
        SpeechService.availableVoices(for: appState.settings.defaultLanguageCode)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Your Profile") {
                    TextField("Your Name", text: $appState.settings.ownerName)
                    TextField("Verified Caller ID (e.g. +9198...)", text: $appState.settings.verifiedCallerID)
                        .keyboardType(.phonePad)
                    Picker("Default Language", selection: $appState.settings.defaultLanguageCode) {
                        ForEach(LanguageOption.all) { lang in
                            Text("\(lang.label) (\(lang.nativeName))").tag(lang.code)
                        }
                    }
                    HStack {
                        Label("AI assistant disclosure", systemImage: "lock.fill")
                            .font(.subheadline)
                        Spacer()
                        StatusPill("Always On", color: MitraTheme.emerald)
                    }
                }

                Section {
                    SecureField("AIza... (Google AI Studio key)", text: $geminiKeyDraft)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("REST Model", text: $appState.settings.geminiModel)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("Live Voice Model", text: $appState.settings.geminiLiveModel)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Picker("Gemini Live Voice", selection: $appState.settings.geminiLiveVoice) {
                        ForEach(AppSettings.defaultLiveVoices, id: \.self) { voice in
                            Text(voice).tag(voice)
                        }
                    }
                    Button("Save API Keys to Keychain") {
                        appState.saveSecrets(geminiKey: geminiKeyDraft, relayToken: relayTokenDraft)
                        appState.persist()
                    }
                    .fontWeight(.semibold)
                } header: {
                    Text("Gemini AI & Live Voice")
                } footer: {
                    Text("Your Gemini key stays encrypted in the iPhone Keychain. Free-tier keys from Google AI Studio work for parsing, scripts, summaries, and Live voice.")
                }

                Section("Free Built-in iPhone Voice (TTS)") {
                    Picker("Voice", selection: $appState.settings.ttsVoiceIdentifier) {
                        Text("Best Automatic (\(LanguageOption.find(appState.settings.defaultLanguageCode).shortTag))").tag("")
                        ForEach(voicesForLanguage, id: \.identifier) { voice in
                            Text("\(voice.name) (\(voice.language))").tag(voice.identifier)
                        }
                    }
                    VStack(alignment: .leading) {
                        Text("Speaking Speed: \(String(format: "%.2f", appState.settings.ttsRate))")
                            .font(.caption)
                        Slider(value: $appState.settings.ttsRate, in: 0.35...0.65)
                    }
                    VStack(alignment: .leading) {
                        Text("Pitch: \(String(format: "%.2f", appState.settings.ttsPitch))")
                            .font(.caption)
                        Slider(value: $appState.settings.ttsPitch, in: 0.80...1.25)
                    }
                    Button {
                        let sample = SmartParser.buildScript(
                            ownerName: appState.settings.ownerName,
                            recipientName: "Rahul",
                            message: "come to Starbucks at 6pm onwards for a meeting",
                            languageCode: appState.settings.defaultLanguageCode,
                            discloseAI: true
                        )
                        appState.speech.speak(
                            sample,
                            languageCode: appState.settings.defaultLanguageCode,
                            voiceIdentifier: appState.settings.ttsVoiceIdentifier,
                            rate: appState.settings.ttsRate,
                            pitch: appState.settings.ttsPitch
                        )
                    } label: {
                        Label("Test Free Voice Sample", systemImage: "speaker.wave.2.fill")
                    }
                }

                Section {
                    TextField("https://your-relay.onrender.com", text: $appState.settings.relayBaseURL)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    SecureField("Relay Bearer Token", text: $relayTokenDraft)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Toggle("Default new tasks to Cloud Auto", isOn: $appState.settings.preferCloudRelay)

                    Button {
                        Task {
                            testingRelay = true
                            appState.saveSecrets(geminiKey: geminiKeyDraft, relayToken: relayTokenDraft)
                            appState.persist()
                            await appState.refreshRelayStatus()
                            testingRelay = false
                            appState.showToast(appState.relayOnline ? "Cloud Relay connected!" : "Could not reach Cloud Relay.")
                        }
                    } label: {
                        HStack {
                            if testingRelay { ProgressView().controlSize(.small) }
                            Text(appState.relayOnline ? "Connected ✓ — Re-check" : "Test Relay Connection")
                        }
                    }
                } header: {
                    Text("Optional Free-Tier Cloud Relay (No Mac Needed)")
                } footer: {
                    Text("Deploy the included `cloud-relay/` folder free on Render, Fly.io, or Oracle Always Free so autonomous phone calls & QR-linked WhatsApp run 24/7 even when your Mac and iPhone are off.")
                }

                Section("SwarVahak Bridges & Legal") {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Supported Bridge URLs:")
                            .font(.caption.weight(.semibold))
                        Text("• Mac Phone.app + Process Tap: http://<mac-ip>:8790\n• Classic ESP32 / Linux Pi HFP: http://<pi-ip>:8791\n• Cloud Relay (WhatsApp QR + Plivo/Twilio): https://<relay>")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    Link("Documentation & Setup Guides", destination: URL(string: "https://swarvahak.pages.dev/docs")!)
                    Link("Privacy Policy", destination: URL(string: "https://swarvahak.pages.dev/privacy")!)
                    Link("Terms & Conditions", destination: URL(string: "https://swarvahak.pages.dev/terms")!)
                }

                Section("Important Reality Check (iOS & India)") {
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Your own SIM works via Mac Phone.app or Classic ESP32 HFP", systemImage: "info.circle.fill")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(MitraTheme.emerald)
                        Text("Apple blocks apps from injecting AI audio directly into an on-device SIM call. SwarVahak keeps it 100% free & local via macOS Phone.app + Process Tap (single BlackHole 2ch) or a Classic ESP32-WROOM-32 Bluetooth HFP board (note: ESP32-S3 lacks Classic BT). For cloud telephony in India, respect TRAI/DLT rules and keep AI disclosure ON.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                }
            }
            .navigationTitle("Settings")
            .onAppear {
                geminiKeyDraft = appState.geminiAPIKey
                relayTokenDraft = appState.relayToken
            }
            .onDisappear {
                appState.persist()
            }
        }
    }
}
