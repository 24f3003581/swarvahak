import SwiftUI

struct HomeView: View {
    @EnvironmentObject private var appState: AppState
    @State private var promptText: String = ""
    @State private var showGeminiLive: Bool = false

    private let quickTemplates: [(label: String, lang: String, prompt: String)] = [
        ("Starbucks 6pm", "EN", "Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks"),
        ("Hindi Reminder", "HI", "Call tomorrow 9:30am Amit in Hindi and ask if he can join dinner at 8pm"),
        ("Hinglish WA", "HI-EN", "Send Hinglish WhatsApp to Priya tomorrow 11am reminding her to share the project PDF"),
        ("Client Follow-up", "EN", "Call tomorrow 3pm Vikram to confirm the site visit address and let me know his response")
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    heroHeader
                    promptComposerCard
                    modeExplainerBanner
                    upcomingSection
                    quickActionsRow
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 28)
            }
            .background(MitraTheme.canvas)
            .navigationTitle("SwarVahak")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        appState.openComposer()
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .font(.title3)
                            .foregroundStyle(MitraTheme.emerald)
                    }
                    .accessibilityLabel("Schedule new call or WhatsApp")
                }
            }
            .sheet(isPresented: $showGeminiLive) {
                GeminiLiveView()
                    .environmentObject(appState)
            }
        }
    }

    private var heroHeader: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(greetingText)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.white.opacity(0.82))
                    Text(appState.settings.ownerName)
                        .font(.title2.weight(.bold))
                        .foregroundStyle(.white)
                }
                Spacer()
                StatusPill(
                    appState.relayOnline ? "Cloud Auto Ready" : "iPhone Free Mode",
                    icon: appState.relayOnline ? "cloud.fill" : "iphone",
                    color: appState.relayOnline ? MitraTheme.emeraldBright : Color.white
                )
            }

            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Away Mode")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                    Text(appState.settings.away.enabled
                         ? "Auto-replying on WhatsApp while you're away"
                         : "Tap to let Mitra handle WhatsApp replies when busy")
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.78))
                        .lineLimit(2)
                }
                Spacer()
                Toggle("", isOn: Binding(
                    get: { appState.settings.away.enabled },
                    set: { newVal in
                        appState.settings.away.enabled = newVal
                        Task { await appState.syncAwayMode() }
                    }
                ))
                .labelsHidden()
                .tint(MitraTheme.emeraldBright)
            }
            .padding(12)
            .background(.white.opacity(0.12))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

            HStack(spacing: 12) {
                statChip(value: "\(appState.upcomingTasks.count)", label: "Scheduled")
                statChip(value: "\(appState.callRecords.count)", label: "Call Logs")
                statChip(value: appState.hasGeminiKey ? "Live" : "Offline", label: "Gemini AI")
            }
        }
        .padding(18)
        .background(MitraTheme.heroGradient)
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .shadow(color: MitraTheme.emeraldDeep.opacity(0.28), radius: 14, y: 8)
    }

    private func statChip(value: String, label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value)
                .font(.headline.weight(.bold))
                .foregroundStyle(.white)
            Text(label)
                .font(.caption2)
                .foregroundStyle(.white.opacity(0.76))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(.white.opacity(0.10))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var promptComposerCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("Tell Mitra what to say", systemImage: "wand.and.stars")
                    .font(.headline)
                Spacer()
                Button {
                    if appState.speech.isListening {
                        appState.speech.stopListening()
                    } else {
                        appState.speech.startListening(languageCode: appState.settings.defaultLanguageCode) { text in
                            promptText = text
                        }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: appState.speech.isListening ? "stop.circle.fill" : "mic.fill")
                        Text(appState.speech.isListening ? "Stop" : "Speak")
                            .font(.caption.weight(.semibold))
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .foregroundStyle(appState.speech.isListening ? .white : MitraTheme.emerald)
                    .background(appState.speech.isListening ? MitraTheme.coral : MitraTheme.emerald.opacity(0.12))
                    .clipShape(Capsule())
                }
            }

            TextField(
                "e.g. Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks",
                text: $promptText,
                axis: .vertical
            )
            .lineLimit(2...4)
            .font(.subheadline)
            .padding(12)
            .background(MitraTheme.elevated)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(quickTemplates, id: \.label) { tpl in
                        Button {
                            promptText = tpl.prompt
                        } label: {
                            HStack(spacing: 4) {
                                Text(tpl.lang)
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(MitraTheme.emerald)
                                Text(tpl.label)
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(.primary)
                            }
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(MitraTheme.elevated)
                            .clipShape(Capsule())
                        }
                    }
                }
            }

            HStack(spacing: 10) {
                Button {
                    let text = promptText.trimmingCharacters(in: .whitespacesAndNewlines)
                    appState.openComposer(with: text.isEmpty ? quickTemplates[0].prompt : text)
                } label: {
                    HStack {
                        Image(systemName: "calendar.badge.plus")
                        Text("Draft & Schedule")
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
                    .background(MitraTheme.emerald)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                Button {
                    showGeminiLive = true
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "waveform")
                        Text("Live")
                            .fontWeight(.semibold)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(MitraTheme.emerald.opacity(0.14))
                    .foregroundStyle(MitraTheme.emerald)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
            }
        }
        .mitraCard()
    }

    @ViewBuilder
    private var modeExplainerBanner: some View {
        if !appState.settings.hasSeenOnboardingBanner && !appState.relayOnline {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top) {
                    Image(systemName: "info.circle.fill")
                        .foregroundStyle(MitraTheme.amber)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Zero-SIM-Fee AI Bridges")
                            .font(.subheadline.weight(.semibold))
                        Text("Use iPhone Free Mode right now, or connect your own SIM at ₹0 telecom cost via Mac Phone.app + BlackHole 2ch (Process Tap) or a ₹400 Classic ESP32-WROOM HFP bridge. Optional Cloud Relay powers 24/7 QR WhatsApp.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 4)
                    Button {
                        appState.settings.hasSeenOnboardingBanner = true
                        appState.persist()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .padding(14)
            .background(MitraTheme.amber.opacity(0.10))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(MitraTheme.amber.opacity(0.35), lineWidth: 0.75)
            )
        }
    }

    private var upcomingSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Upcoming Schedule")
                    .font(.headline)
                Spacer()
                Text("\(appState.upcomingTasks.count) queued")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            if appState.upcomingTasks.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "calendar.badge.checkmark")
                        .font(.title2)
                        .foregroundStyle(MitraTheme.emerald)
                    Text("No upcoming calls or messages")
                        .font(.subheadline.weight(.medium))
                    Text("Type or speak an instruction above to schedule your first AI call.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .mitraCard(padding: 22)
            } else {
                ForEach(appState.upcomingTasks) { task in
                    TaskCardView(task: task)
                }
            }
        }
    }

    private var quickActionsRow: some View {
        HStack(spacing: 12) {
            Button {
                showGeminiLive = true
            } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Image(systemName: "waveform.circle.fill")
                        .font(.title2)
                        .foregroundStyle(MitraTheme.emerald)
                    Text("Gemini Live")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                    Text("Real-time voice chat on iPhone")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .mitraCard(padding: 14)
            }

            Button {
                appState.selectedTab = 2
            } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Image(systemName: "qrcode.viewfinder")
                        .font(.title2)
                        .foregroundStyle(MitraTheme.whatsappGreen)
                    Text("WhatsApp Link")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                    Text(appState.whatsappState.label)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .mitraCard(padding: 14)
            }
        }
    }

    private var greetingText: String {
        let hour = Calendar.current.component(.hour, from: Date())
        switch hour {
        case 5..<12: return "Good morning,"
        case 12..<17: return "Good afternoon,"
        case 17..<22: return "Good evening,"
        default: return "Ready when you're away,"
        }
    }
}

struct TaskCardView: View {
    @EnvironmentObject private var appState: AppState
    let task: ScheduledTask

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(task.title)
                        .font(.subheadline.weight(.semibold))
                    Text(task.recipients.map(\.name).joined(separator: ", ").isEmpty
                         ? "No contact selected"
                         : task.recipients.map(\.name).joined(separator: ", "))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                StatusPill(task.language.shortTag, color: MitraTheme.slateBlue)
                StatusPill(
                    task.mode == .cloudRelay ? "Cloud" : "Free",
                    icon: task.mode == .cloudRelay ? "cloud.fill" : "iphone",
                    color: task.mode == .cloudRelay ? MitraTheme.emerald : .secondary
                )
            }

            HStack(spacing: 12) {
                Label(task.scheduledFor.formatted(date: .abbreviated, time: .shortened), systemImage: "clock")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.primary)
                Label(task.channel.label, systemImage: task.channel.systemImage)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Text("\"\(task.script)\"")
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(2)
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(MitraTheme.elevated)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

            HStack(spacing: 8) {
                Button {
                    appState.startSimulation(for: task)
                } label: {
                    Label("Test AI Call", systemImage: "play.fill")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(MitraTheme.emerald)
                        .foregroundStyle(.white)
                        .clipShape(Capsule())
                }

                Button {
                    appState.speech.speak(
                        task.script,
                        languageCode: task.languageCode,
                        voiceIdentifier: appState.settings.ttsVoiceIdentifier,
                        rate: appState.settings.ttsRate,
                        pitch: appState.settings.ttsPitch
                    )
                } label: {
                    Label("Speak", systemImage: "speaker.wave.2.fill")
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .background(MitraTheme.elevated)
                        .foregroundStyle(.primary)
                        .clipShape(Capsule())
                }

                if let first = task.recipients.first {
                    Button {
                        Task {
                            await appState.sendWhatsAppViaRelayOrFallback(
                                phone: first.normalizedPhone,
                                name: first.name,
                                message: task.whatsappMessage,
                                languageCode: task.languageCode
                            )
                        }
                    } label: {
                        Label("WA", systemImage: "message.fill")
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 7)
                            .background(MitraTheme.whatsappGreen.opacity(0.16))
                            .foregroundStyle(MitraTheme.emeraldDeep)
                            .clipShape(Capsule())
                    }
                }

                Spacer()

                Menu {
                    if let first = task.recipients.first {
                        Button("Call via iPhone SIM", systemImage: "phone") {
                            appState.openNativeCall(phone: first.normalizedPhone)
                        }
                    }
                    Button("Cancel Schedule", systemImage: "xmark.circle") {
                        appState.cancelTask(task)
                    }
                    Button("Delete", systemImage: "trash", role: .destructive) {
                        appState.deleteTask(task)
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .font(.title3)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .mitraCard(padding: 14)
    }
}
