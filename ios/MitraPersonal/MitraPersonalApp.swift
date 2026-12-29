import SwiftUI

@main
struct MitraPersonalApp: App {
    @StateObject private var appState = AppState()

    var body: some Scene {
        WindowGroup {
            RootTabView()
                .environmentObject(appState)
                .tint(MitraTheme.emerald)
                .task {
                    await appState.refreshRelayStatus()
                }
        }
    }
}
