import SwiftUI

struct RootTabView: View {
    @EnvironmentObject private var appState: AppState

    var body: some View {
        ZStack(alignment: .bottom) {
            TabView(selection: $appState.selectedTab) {
                HomeView()
                    .tabItem {
                        Label("Schedule", systemImage: "sparkles")
                    }
                    .tag(0)

                CallsView()
                    .tabItem {
                        Label("Calls", systemImage: "phone.badge.waveform.fill")
                    }
                    .tag(1)

                WhatsAppView()
                    .tabItem {
                        Label("WhatsApp", systemImage: "message.badge.waveform.fill")
                    }
                    .tag(2)

                SettingsView()
                    .tabItem {
                        Label("Settings", systemImage: "slider.horizontal.3")
                    }
                    .tag(3)
            }

            if let toast = appState.toastMessage {
                HStack(spacing: 8) {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(MitraTheme.emeraldBright)
                    Text(toast)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .background(.black.opacity(0.86))
                .clipShape(Capsule())
                .shadow(color: .black.opacity(0.22), radius: 12, y: 6)
                .padding(.horizontal, 20)
                .padding(.bottom, 64)
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: appState.toastMessage)
        .sheet(isPresented: $appState.showComposerSheet) {
            ScheduleComposerView(initialPrompt: appState.composerInitialPrompt)
                .environmentObject(appState)
        }
        .fullScreenCover(item: $appState.activeSimulationTask) { task in
            LiveCallView(task: task)
                .environmentObject(appState)
        }
    }
}
