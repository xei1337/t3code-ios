import SwiftUI

// Minimal companion so the IPA embeds a Watch app. Notification actions (EVET/HAYIR)
// registered by the iPhone app are mirrored to the Watch by the system.
@main
struct T3WatchApp: App {
  var body: some Scene {
    WindowGroup {
      VStack(spacing: 6) {
        Image(systemName: "bell.badge")
          .font(.title2)
        Text("T3 Code")
          .font(.headline)
        Text("Bildirimler iPhone'dan gelir")
          .font(.caption2)
          .multilineTextAlignment(.center)
      }
    }
  }
}
