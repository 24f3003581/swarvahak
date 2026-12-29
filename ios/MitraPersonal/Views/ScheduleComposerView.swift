import SwiftUI

struct ScheduleComposerView: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss

    let initialPrompt: String

    @State private var instruction: String = ""
    @State private var title: String = ""
    @State private var script: String = ""
    @State private var whatsappMessage: String = ""
    @State private var scheduledDate: Date = Calendar.current.date(byAdding: .hour, value: 1, to: Date()) ?? Date()
    @State private var languageCode: String = "en-IN"
    @State private var channel: TaskChannel = .callThenWhatsApp
    @State private var mode: TaskExecutionMode = .onDeviceFree
    @State private var discloseAI: Bool = true
    @State private var sendFollowUp: Bool = true

    @State private var recipients: [ContactRecipient] = []
    @State private var manualName: String = ""
    @State private var manualPhone: String = ""
    @State private var showContactPicker: Bool = false
    @State private var isParsing: Bool = false
    @State private var exportedAudioURL: URL?
    @State private var showShareSheet: Bool = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Natural Language Command") {
                    TextField(
                        "Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks",
                        text: $instruction,
                        axis: .vertical
                    )
                    .lineLimit(2...4)

                    HStack {
                        Button {
                            Task { await runSmartParse() }
                        } label: {
                            HStack(spacing: 6) {
                                if isParsing {
                                    ProgressView().controlSize(.small)
                                } else {
                                    Image(systemName: "sparkles")
                                }
                                Text(appState.hasGeminiKey ? "Parse with Gemini AI" : "Smart Parse (Offline)")
                                    .fontWeight(.semibold)
                            }
                        }
                        .disabled(instruction.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isParsing)

                        Spacer()

                        Button {
                            if appState.speech.isListening {
                                appState.speech.stopListening()
                            } else {
                                appState.speech.startListening(languageCode: languageCode) { text in
                                    instruction = text
                                }
                            }
                        } label: {
                            Image(systemName: appState.speech.isListening ? "stop.circle.fill" : "mic.circle.fill")
                                .font(.title2)
                                .foregroundStyle(appState.speech.isListening ? MitraTheme.coral : MitraTheme.emerald)
                        }
                        .buttonStyle(.plain)
                    }
                }

                Section("Recipients (One or Multiple)") {
                    ForEach(recipients) { rec in
                        HStack {
                            VStack(alignment: .leading) {
                                Text(rec.name).font(.subheadline.weight(.medium))
                                Text(rec.phone).font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button(role: .destructive) {
                                recipients.removeAll { $0.id == rec.id }
                            } label: {
                                Image(systemName: "minus.circle.fill")
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    Button {
                        showContactPicker = true
                    } label: {
                        Label("Pick from iPhone Contacts", systemImage: "person.crop.circle.badge.plus")
                    }

                    HStack(spacing: 8) {
                        TextField("Name", text: $manualName)
                        TextField("+9198...", text: $manualPhone)
                            .keyboardType(.phonePad)
                        Button("Add") {
                            let cleanPhone = manualPhone.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !cleanPhone.isEmpty else { return }
                            recipients.append(ContactRecipient(
                                name: manualName.isEmpty ? cleanPhone : manualName,
                                phone: cleanPhone
                            ))
                            manualName = ""
                            manualPhone = ""
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(MitraTheme.emerald)
                        .disabled(manualPhone.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }

                Section("Schedule, Language & Channel") {
                    TextField("Task title", text: $title)
                    DatePicker("Call / Send Time", selection: $scheduledDate, displayedComponents: [.date, .hourAndMinute])

                    Picker("Language", selection: $languageCode) {
                        ForEach(LanguageOption.all) { lang in
                            Text("\(lang.label) (\(lang.nativeName))").tag(lang.code)
                        }
                    }

                    Picker("Channel", selection: $channel) {
                        ForEach(TaskChannel.allCases) { ch in
                            Text(ch.label).tag(ch)
                        }
                    }
                    .pickerStyle(.segmented)

                    Picker("Delivery Mode", selection: $mode) {
                        Text("iPhone Free").tag(TaskExecutionMode.onDeviceFree)
                        Text(appState.relayOnline ? "Cloud Auto ✓" : "Cloud Auto (Offline)").tag(TaskExecutionMode.cloudRelay)
                    }

                    HStack {
                        Label("AI assistant disclosure", systemImage: "lock.fill")
                            .font(.subheadline)
                        Spacer()
                        StatusPill("Always On", color: MitraTheme.emerald)
                    }
                    Toggle("Auto WhatsApp follow-up after call", isOn: $sendFollowUp)
                }

                Section("Phone Call Script (Any Language)") {
                    TextEditor(text: $script)
                        .frame(minHeight: 96)
                        .font(.subheadline)

                    HStack {
                        Button {
                            appState.speech.speak(
                                script,
                                languageCode: languageCode,
                                voiceIdentifier: appState.settings.ttsVoiceIdentifier,
                                rate: appState.settings.ttsRate,
                                pitch: appState.settings.ttsPitch
                            )
                        } label: {
                            Label(appState.speech.isSpeaking ? "Speaking..." : "Preview Free Voice", systemImage: "speaker.wave.2.fill")
                        }
                        .disabled(script.isEmpty)

                        Spacer()

                        Button {
                            Task {
                                if let url = await appState.speech.exportAudioNote(
                                    text: script,
                                    languageCode: languageCode,
                                    voiceIdentifier: appState.settings.ttsVoiceIdentifier,
                                    rate: appState.settings.ttsRate
                                ) {
                                    exportedAudioURL = url
                                    showShareSheet = true
                                }
                            }
                        } label: {
                            Label("Share Audio", systemImage: "square.and.arrow.up")
                        }
                        .disabled(script.isEmpty)
                    }
                }

                if channel != .call || sendFollowUp {
                    Section("WhatsApp Message") {
                        TextEditor(text: $whatsappMessage)
                            .frame(minHeight: 74)
                            .font(.subheadline)
                    }
                }

                Section {
                    if mode == .onDeviceFree {
                        Text("iPhone Free Mode schedules a local notification with one-tap Call (SIM), Test AI Simulator, and WhatsApp buttons. Switch to Cloud Auto (with free-tier Relay deployed) for unattended calls.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    } else {
                        Text("Cloud Auto Mode sends this schedule to your Relay server so Twilio/Plivo & QR-linked WhatsApp deliver it even if your iPhone is asleep or locked.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("Schedule Task")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task { await saveTask() }
                    }
                    .fontWeight(.semibold)
                    .disabled(script.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && whatsappMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .onAppear {
                languageCode = appState.settings.defaultLanguageCode
                discloseAI = true
                mode = (appState.relayOnline && appState.settings.preferCloudRelay) ? .cloudRelay : .onDeviceFree
                instruction = initialPrompt
                if !initialPrompt.isEmpty {
                    applyDraft(SmartParser.parseOffline(
                        instruction: initialPrompt,
                        ownerName: appState.settings.ownerName,
                        defaultLanguageCode: languageCode
                    ))
                } else {
                    script = SmartParser.buildScript(
                        ownerName: appState.settings.ownerName,
                        recipientName: nil,
                        message: "join the meeting at Starbucks at 6pm onwards",
                        languageCode: languageCode,
                        discloseAI: discloseAI
                    )
                    whatsappMessage = SmartParser.buildWhatsAppMessage(
                        ownerName: appState.settings.ownerName,
                        recipientName: nil,
                        message: "join the meeting at Starbucks at 6pm onwards",
                        languageCode: languageCode,
                        discloseAI: discloseAI
                    )
                }
            }
            .sheet(isPresented: $showContactPicker) {
                ContactPickerSheet(selected: $recipients)
                    .environmentObject(appState)
            }
            .sheet(isPresented: $showShareSheet) {
                if let url = exportedAudioURL {
                    ActivityShareSheet(items: [url])
                }
            }
        }
    }

    private func runSmartParse() async {
        isParsing = true
        defer { isParsing = false }
        let draft = await GeminiService.parseAndDraft(
            instruction: instruction,
            ownerName: appState.settings.ownerName,
            defaultLanguageCode: languageCode,
            discloseAI: discloseAI,
            apiKey: appState.geminiAPIKey,
            model: appState.settings.geminiModel
        )
        applyDraft(draft)
    }

    private func applyDraft(_ draft: ParsedCallDraft) {
        title = draft.title
        scheduledDate = draft.scheduledDate
        languageCode = draft.languageCode
        channel = draft.channel
        script = draft.script
        whatsappMessage = draft.whatsappMessage
        if recipients.isEmpty, let firstName = draft.recipientNames.first {
            // Try auto-match in contacts list
            if let match = appState.contacts.contacts.first(where: { $0.name.lowercased().contains(firstName.lowercased()) }) {
                recipients = [match]
            } else {
                manualName = firstName
            }
        }
    }

    private func saveTask() async {
        let finalRecipients: [ContactRecipient]
        if recipients.isEmpty && !manualPhone.trimmingCharacters(in: .whitespaces).isEmpty {
            finalRecipients = [ContactRecipient(name: manualName.isEmpty ? manualPhone : manualName, phone: manualPhone)]
        } else if recipients.isEmpty && !manualName.isEmpty {
            finalRecipients = [ContactRecipient(name: manualName, phone: "")]
        } else {
            finalRecipients = recipients
        }

        let task = ScheduledTask(
            title: title.trimmingCharacters(in: .whitespaces).isEmpty ? "AI Assistant Task" : title,
            instruction: instruction,
            script: script,
            whatsappMessage: whatsappMessage,
            recipients: finalRecipients,
            languageCode: languageCode,
            channel: channel,
            mode: mode,
            scheduledFor: scheduledDate,
            discloseAI: discloseAI,
            sendFollowUpOnWhatsApp: sendFollowUp
        )
        await appState.addTask(task)
        dismiss()
    }
}

struct ContactPickerSheet: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @Binding var selected: [ContactRecipient]
    @State private var query: String = ""

    private var filtered: [ContactRecipient] {
        if query.isEmpty { return appState.contacts.contacts }
        return appState.contacts.contacts.filter {
            $0.name.localizedCaseInsensitiveContains(query) || $0.phone.contains(query)
        }
    }

    var body: some View {
        NavigationStack {
            List {
                if filtered.isEmpty {
                    VStack(spacing: 8) {
                        Image(systemName: "person.2.slash")
                            .font(.title2)
                            .foregroundStyle(.secondary)
                        Text(appState.contacts.authorizationState == .denied
                             ? "Contacts access denied. Enable in iOS Settings or add manually."
                             : "No contacts found on this device/simulator.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 24)
                } else {
                    ForEach(filtered) { contact in
                        let isChosen = selected.contains(where: { $0.phone == contact.phone })
                        Button {
                            if isChosen {
                                selected.removeAll { $0.phone == contact.phone }
                            } else {
                                selected.append(contact)
                            }
                        } label: {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(contact.name).foregroundStyle(.primary)
                                    Text(contact.phone).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: isChosen ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(isChosen ? MitraTheme.emerald : .secondary)
                            }
                        }
                    }
                }
            }
            .searchable(text: $query, prompt: "Search name or number")
            .navigationTitle("Pick Contacts")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .task {
                await appState.contacts.requestAndLoad()
            }
        }
    }
}

struct ActivityShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
