import AVFoundation
import SwiftUI
import WatchKit
import WatchConnectivity

// Push to talk: the recording goes to the iPhone, which turns it into text, asks the computer
// and sends the answer back to be read aloud.
final class Voice: NSObject, ObservableObject, WCSessionDelegate, AVAudioRecorderDelegate {
  enum Phase { case idle, listening, waiting }

  @Published var phase = Phase.idle
  @Published var line = "Dokun ve konuş"

  // Keeps the message under WatchConnectivity's 64 KB limit at 24 kbps.
  private let maxSeconds = 15.0
  private let speaker = AVSpeechSynthesizer()
  private var recorder: AVAudioRecorder?
  private var history: [[String: String]] = []
  private var questionId: String?
  private var heard = ""
  private let file = FileManager.default.temporaryDirectory.appendingPathComponent("question.m4a")

  override init() {
    super.init()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func tap() {
    speaker.stopSpeaking(at: .immediate)
    switch phase {
    case .idle: start()
    case .listening: recorder?.stop()
    case .waiting:
      questionId = nil
      show("Dokun ve konuş")
    }
  }

  private func start() {
    AVAudioApplication.requestRecordPermission { granted in
      DispatchQueue.main.async {
        guard granted else { return self.show("Mikrofon izni kapalı") }
        self.record()
      }
    }
  }

  private func record() {
    do {
      let audio = AVAudioSession.sharedInstance()
      try audio.setCategory(.playAndRecord, mode: .default)
      try audio.setActive(true)
      let recorder = try AVAudioRecorder(
        url: file,
        settings: [
          AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
          AVSampleRateKey: 16_000,
          AVNumberOfChannelsKey: 1,
          AVEncoderBitRateKey: 24_000,
        ])
      recorder.delegate = self
      guard recorder.record(forDuration: maxSeconds) else { return show("Kayıt başlamadı") }
      self.recorder = recorder
      phase = .listening
      line = "Dinliyorum…"
      WKInterfaceDevice.current().play(.start)
    } catch {
      show("Kayıt başlamadı")
    }
  }

  // Reached both by the second tap and by the time limit.
  func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
    DispatchQueue.main.async { self.send() }
  }

  private func send() {
    WKInterfaceDevice.current().play(.stop)
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable else {
      return show("Telefona ulaşamıyorum")
    }
    guard let audio = try? Data(contentsOf: file) else { return show("Kayıt okunamadı") }
    let id = UUID().uuidString
    questionId = id
    heard = ""
    phase = .waiting
    line = "Düşünüyorum…"
    session.sendMessage(["id": id, "audio": audio, "history": history], replyHandler: nil) { _ in
      DispatchQueue.main.async {
        if self.questionId == id { self.show("Gönderemedim, tekrar dene") }
      }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 90) {
      if self.questionId == id { self.show("Cevap gelmedi. Telefonda T3 Code'u aç.") }
    }
  }

  private func show(_ text: String) {
    questionId = nil
    phase = .idle
    line = text
  }

  private func receive(_ payload: [String: Any]) {
    DispatchQueue.main.async {
      guard let id = payload["id"] as? String, id == self.questionId else { return }
      if let text = payload["heard"] as? String {
        self.heard = text
        self.line = "“\(text)”"
      }
      guard let reply = payload["reply"] as? String else { return }
      if !self.heard.isEmpty {
        self.history += [
          ["role": "user", "text": String(self.heard.prefix(200))],
          ["role": "assistant", "text": String(reply.prefix(200))],
        ]
        self.history = Array(self.history.suffix(4))
      }
      self.show(reply)
      self.speak(reply)
    }
  }

  private func speak(_ text: String) {
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
    try? AVAudioSession.sharedInstance().setActive(true)
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = AVSpeechSynthesisVoice(language: "tr-TR")
    speaker.speak(utterance)
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    receive(message)
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    receive(userInfo)
  }
}

struct ContentView: View {
  @StateObject private var voice = Voice()

  private var icon: String {
    switch voice.phase {
    case .idle: "mic.fill"
    case .listening: "arrow.up"
    case .waiting: "ellipsis"
    }
  }

  var body: some View {
    ScrollView {
      VStack(spacing: 10) {
        Image("Logo")
          .resizable()
          .frame(width: 34, height: 34)
          .clipShape(Circle())
          .accessibilityHidden(true)
        Button(action: voice.tap) {
          Image(systemName: icon)
            .font(.system(size: 38, weight: .semibold))
            .foregroundStyle(voice.phase == .listening ? .white : .black)
            .frame(width: 92, height: 92)
            .background(voice.phase == .listening ? Color.red : Color.white, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(voice.phase == .listening ? "Gönder" : "Konuş")
        Text(voice.line)
          .font(.footnote)
          .multilineTextAlignment(.center)
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity)
    }
  }
}

@main
struct T3WatchApp: App {
  var body: some Scene {
    WindowGroup { ContentView() }
  }
}
