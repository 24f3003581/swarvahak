import SwiftUI

struct WhatsAppView: View {
    @EnvironmentObject private var appState: AppState
    @State private var quickName: String = ""
    @State private var quickPhone: String = "+91"
    @State private var quickMessage: String = "Hi, this is Ankit Gupta's AI assistant. Please confirm if you can join at Starbucks at 6pm onwards!"
    @State private var quickLang: String = "en-IN"
    @State private var isPollingQR: Bool = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    qrLinkCard
                    awayAutoReplyCard
                    quickSendCard
                    logsSection
                }
                .padding(.horizontal, 16)
                .padding(.top, 8)
                .padding(.bottom, 28)
            }
            .background(MitraTheme.canvas)
            .navigationTitle("WhatsApp Assistant")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task { await appState.refreshWhatsAppStatus() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .accessibilityLabel("Refresh WhatsApp link status")
                }
            }
            .onAppear {
                quickLang = appState.settings.defaultLanguageCode
            }
        }
    }

    private var qrLinkCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("Personal WhatsApp (QR Link)", systemImage: "qrcode.viewfinder")
                    .font(.headline)
                Spacer()
                StatusPill(
                    appState.whatsappState.label,
                    icon: appState.whatsappState == .connected ? "checkmark.circle.fill" : "link",
                    color: appState.whatsappState == .connected ? MitraTheme.whatsappGreen : MitraTheme.amber
                )
            }

            if appState.whatsappState == .connected {
                HStack(spacing: 12) {
                    Image(systemName: "checkmark.seal.fill")
                        .font(.title)
                        .foregroundStyle(MitraTheme.whatsappGreen)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Linked & Ready")
                            .font(.subheadline.weight(.bold))
                        Text(appState.whatsappPhone ?? "Personal WhatsApp active on Cloud Relay")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                }
                .padding(12)
                .background(MitraTheme.whatsappGreen.opacity(0.12))
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            } else if let qr = appState.whatsappQR, !qr.isEmpty {
                VStack(spacing: 10) {
                    QRCodeView(payload: qr, size: 200)
                    Text("Open WhatsApp → Settings → Linked Devices → Link a Device, and scan this code.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
            } else {
                Text("To keep your personal WhatsApp QR link alive 24/7 for scheduled messages & Away Auto-Reply while your phone is locked, deploy the free-tier `cloud-relay` folder (no Mac needed!) and paste its URL in Settings. Even without it, Quick Send below works right now via WhatsApp deep link.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            HStack(spacing: 10) {
                Button {
                    Task {
                        isPollingQR = true
                        await appState.startWhatsAppQRPairing()
                        try? await Task.sleep(nanoseconds: 2_000_000_000)
                        await appState.refreshWhatsAppStatus()
                        isPollingQR = false
                    }
                } label: {
                    HStack {
                        if isPollingQR { ProgressView().controlSize(.small).tint(.white) }
                        Text(appState.whatsappState == .connected ? "Refresh Link" : "Generate Pairing QR")
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 11)
                    .background(MitraTheme.whatsappGreen)
                    .foregroundStyle(.black)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                if appState.whatsappState == .connected {
                    Button(role: .destructive) {
                        Task {
                            try? await appState.relayClient.logoutWhatsApp()
                            appState.whatsappState = .disconnected
                            appState.whatsappQR = nil
                        }
                    } label: {
                        Text("Unlink")
                            .fontWeight(.semibold)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 11)
                            .background(MitraTheme.coral.opacity(0.14))
                            .foregroundStyle(MitraTheme.coral)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
            }

            Text("Note: QR-linked automation uses Baileys (unofficial WhatsApp Web protocol). Use responsibly for personal low-volume messages & auto-replies.")
                .font(.caption2)
                .foregroundStyle(.tertiary)
        }
        .mitraCard()
    }

    private var awayAutoReplyCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("Away Auto-Reply", systemImage: "moon.zzz.fill")
                    .font(.headline)
                    .foregroundStyle(.primary)
                Spacer()
                Toggle("", isOn: Binding(
                    get: { appState.settings.away.enabled },
                    set: { newVal in
                        appState.settings.away.enabled = newVal
                        Task { await appState.syncAwayMode() }
                    }
                ))
                .labelsHidden()
                .tint(MitraTheme.emerald)
            }

            TextField("Tell Mitra what to reply while you're away...", text: $appState.settings.away.customStatus, axis: .vertical)
                .lineLimit(2...4)
                .font(.subheadline)
                .padding(10)
                .background(MitraTheme.elevated)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            HStack {
                Label("AI disclosure: Always On", systemImage: "lock.fill")
                    .font(.caption)
                    .foregroundStyle(MitraTheme.emerald)
                Spacer()
                Toggle("Groups", isOn: $appState.settings.away.replyToGroups)
                    .font(.caption)
            }

            TextField("Allowlist phones (comma-separated, optional)", text: $appState.settings.away.allowedNumbersCSV)
                .font(.caption)
                .padding(9)
                .background(MitraTheme.elevated)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

            Button {
                Task { await appState.syncAwayMode() }
            } label: {
                Label("Save Away Rule", systemImage: "checkmark.circle.fill")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(MitraTheme.emerald.opacity(0.14))
                    .foregroundStyle(MitraTheme.emerald)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
        .mitraCard()
    }

    private var quickSendCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Send Quick Message", systemImage: "paperplane.fill")
                .font(.headline)

            HStack(spacing: 8) {
                TextField("Name", text: $quickName)
                    .padding(10)
                    .background(MitraTheme.elevated)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                TextField("+9198...", text: $quickPhone)
                    .keyboardType(.phonePad)
                    .padding(10)
                    .background(MitraTheme.elevated)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
            .font(.subheadline)

            TextField("Message...", text: $quickMessage, axis: .vertical)
                .lineLimit(2...4)
                .font(.subheadline)
                .padding(10)
                .background(MitraTheme.elevated)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

            Button {
                Task {
                    await appState.sendWhatsAppViaRelayOrFallback(
                        phone: quickPhone,
                        name: quickName.isEmpty ? quickPhone : quickName,
                        message: quickMessage,
                        languageCode: quickLang
                    )
                }
            } label: {
                Label(appState.whatsappState == .connected ? "Send Automatically" : "Open in WhatsApp", systemImage: "message.fill")
                    .fontWeight(.semibold)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
                    .background(MitraTheme.emerald)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
        .mitraCard()
    }

    private var logsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Activity Log")
                .font(.headline)

            if appState.whatsappLogs.isEmpty {
                Text("No WhatsApp activity yet.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .mitraCard()
            } else {
                ForEach(appState.whatsappLogs) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(item.contactName)
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            StatusPill(
                                item.direction == "auto_reply" ? "Auto Reply" : (item.status == "sent_via_relay" ? "Sent" : item.status.capitalized),
                                color: item.direction == "auto_reply" ? MitraTheme.amber : MitraTheme.emerald
                            )
                        }
                        Text(item.text)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Text(item.timestamp.formatted(date: .abbreviated, time: .shortened))
                            .font(.caption2)
                            .foregroundStyle(.tertiary)
                    }
                    .mitraCard(padding: 12)
                }
            }
        }
    }
}
