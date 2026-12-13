import SwiftUI
import WatchConnectivity

// Sends a command to the paired iPhone, which relays it to the server.
// The iPhone-side receiver is not wired yet: until then `sent` only means "handed to WatchConnectivity".
final class PhoneLink: NSObject, ObservableObject, WCSessionDelegate {
  @Published var status = "Hazır"

  override init() {
    super.init()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func send(_ text: String) {
    let command = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !command.isEmpty else { return }
    let session = WCSession.default
    guard session.activationState == .activated else {
      status = "Telefon bağlı değil"
      return
    }
    session.transferUserInfo(["command": command, "at": Date().timeIntervalSince1970])
    status = "Gönderildi: \(command)"
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    DispatchQueue.main.async {
      if let error {
        self.status = "Hata: \(error.localizedDescription)"
      } else if !session.isCompanionAppInstalled {
        self.status = "iPhone uygulaması yok"
      }
    }
  }
}

struct ContentView: View {
  @StateObject private var link = PhoneLink()
  @State private var spoken = ""

  private let quick = ["Su ekle", "Yemek logla", "Ne yedim?"]

  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        // Tapping a TextField on watchOS opens system dictation.
        TextField("Konuş", text: $spoken)
          .submitLabel(.send)
          .onSubmit {
            link.send(spoken)
            spoken = ""
          }
        ForEach(quick, id: \.self) { label in
          Button(label) { link.send(label) }
        }
        Text(link.status)
          .font(.caption2)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
      }
    }
  }
}

@main
struct T3WatchApp: App {
  var body: some Scene {
    WindowGroup { ContentView() }
  }
}
