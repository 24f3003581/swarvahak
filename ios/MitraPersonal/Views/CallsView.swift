import SwiftUI

struct CallsView: View {
    @EnvironmentObject private var appState: AppState
    @State private var selectedRecord: CallRecord?
    @State private var showGeminiLive: Bool = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    launchCards
                    historySection
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 28)
            }
            .background(MitraTheme.canvas)
            .navigationTitle("Calls & Transcripts")
            .sheet(item: $selectedRecord) { record in
                CallDetailSheet(record: record)
                    .environmentObject(appState)
            }
            .sheet(isPresented: $showGeminiLive) {
                GeminiLiveView()
                    .environmentObject(appState)
            }
        }
    }

    private var launchCards: some View {
        HStack(spacing: 12) {
            Button {
                let demoTask = appState.upcomingTasks.first ?? ScheduledTask(
                    title: "Starbucks Meeting Demo",
                    instruction: "Tell Rahul to come to meeting at 6pm at Starbucks",
                    script: "Hello! I am \(appState.settings.ownerName)'s AI call assistant. I wanted to inform you that \(appState.settings.ownerName) has requested you to come to Starbucks at 6pm onwards for a meeting. Please let me know your response.",
                    whatsappMessage: "Hi Rahul, this is \(appState.settings.ownerName)'s AI assistant. Please confirm if you can join at Starbucks at 6pm onwards.",
                    recipients: [ContactRecipient(name: "Rahul Sharma", phone: "+919876543210")],
                    languageCode: appState.settings.defaultLanguageCode,
                    channel: .callThenWhatsApp,
                    mode: .onDeviceFree,
                    scheduledFor: Date()
                )
                appState.startSimulation(for: demoTask)
            } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Image(systemName: "phone.arrow.up.right.fill")
                        .font(.title2)
                        .foregroundStyle(.white)
                    Text("Test AI Call")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.white)
                    Text("Free TTS + Live Whisper")
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.8))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
                .background(MitraTheme.heroGradient)
                .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            }

            Button {
                showGeminiLive = true
            } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Image(systemName: "waveform")
                        .font(.title2)
                        .foregroundStyle(MitraTheme.emerald)
                    Text("Gemini Live")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.primary)
                    Text("Direct iPhone voice AI")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .mitraCard(padding: 16)
            }
        }
    }

    private var historySection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Recent Call Summaries")
                .font(.headline)

            if appState.callRecords.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "phone.down.waves.left.and.right")
                        .font(.title2)
                        .foregroundStyle(.secondary)
                    Text("No call transcripts yet")
                        .font(.subheadline.weight(.medium))
                    Text("Tap Test AI Call above to hear Mitra speak and capture a live transcript.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .mitraCard(padding: 24)
            } else {
                ForEach(appState.callRecords) { record in
                    Button {
                        selectedRecord = record
                    } label: {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(record.recipientName)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                    Text(record.startedAt.formatted(date: .abbreviated, time: .shortened))
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                StatusPill(record.outcome, color: MitraTheme.emerald)
                            }
                            Text(record.summary)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.leading)
                                .lineLimit(2)

                            HStack(spacing: 10) {
                                Label("\(record.durationSeconds)s", systemImage: "timer")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                Label(record.language.shortTag, systemImage: "globe")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                if record.followUpSent {
                                    Label("WA Sent", systemImage: "checkmark.message.fill")
                                        .font(.caption2)
                                        .foregroundStyle(MitraTheme.whatsappGreen)
                                }
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption2)
                                    .foregroundStyle(.tertiary)
                            }
                        }
                        .mitraCard(padding: 14)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}

struct CallDetailSheet: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    let record: CallRecord

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(record.recipientName)
                                .font(.title3.weight(.bold))
                            Spacer()
                            StatusPill(record.outcome, color: MitraTheme.emerald)
                        }
                        Text("\(record.recipientPhone) • \(record.language.label) • \(record.durationSeconds)s")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .mitraCard()

                    VStack(alignment: .leading, spacing: 6) {
                        Label("AI Summary", systemImage: "text.alignleft")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(MitraTheme.emerald)
                        Text(record.summary)
                            .font(.subheadline)
                        Divider().padding(.vertical, 4)
                        Label("Next Step", systemImage: "arrow.right.circle.fill")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                        Text(record.nextStep)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .mitraCard()

                    VStack(alignment: .leading, spacing: 10) {
                        Text("Full Transcript")
                            .font(.headline)
                        ForEach(record.transcript) { line in
                            HStack(alignment: .top, spacing: 10) {
                                Text(line.speaker.displayName)
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(line.speaker == .assistant ? MitraTheme.emerald : (line.speaker == .whisper ? MitraTheme.amber : MitraTheme.slateBlue))
                                    .frame(width: 66, alignment: .leading)
                                Text(line.text)
                                    .font(.subheadline)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(10)
                            .background(MitraTheme.elevated)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                    .mitraCard()

                    Button {
                        Task {
                            await appState.sendWhatsAppViaRelayOrFallback(
                                phone: record.recipientPhone,
                                name: record.recipientName,
                                message: "Hi \(record.recipientName), quick follow-up from \(appState.settings.ownerName)'s AI call: \(record.summary)",
                                languageCode: record.languageCode
                            )
                        }
                    } label: {
                        Label("Send Follow-up on WhatsApp", systemImage: "message.fill")
                            .fontWeight(.semibold)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 13)
                            .background(MitraTheme.whatsappGreen)
                            .foregroundStyle(.black)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
                .padding(16)
            }
            .background(MitraTheme.canvas)
            .navigationTitle("Call Report")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}
