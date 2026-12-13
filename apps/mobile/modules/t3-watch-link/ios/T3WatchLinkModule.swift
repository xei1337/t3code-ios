import ExpoModulesCore
import Speech
import UIKit
import WatchConnectivity

/// Receives a recording from the watch, turns it into text and hands it to JavaScript.
/// All state is touched on the main queue only.
final class WatchLink: NSObject, WCSessionDelegate {
  static let shared = WatchLink()

  /// Questions that arrive before JavaScript listens (cold background launch) wait here.
  var listener: (([String: Any]) -> Void)? {
    didSet {
      guard let listener else { return }
      pending.forEach(listener)
      pending = []
    }
  }
  private var pending: [[String: Any]] = []
  private var background: [String: UIBackgroundTaskIdentifier] = [:]
  private var recognizer: SFSpeechRecognizer?

  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  /// The prompt only appears while the app is on screen, so ask then rather than mid-question.
  func requestSpeechPermission() {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated,
      WCSession.default.isWatchAppInstalled,
      UIApplication.shared.applicationState == .active,
      SFSpeechRecognizer.authorizationStatus() == .notDetermined
    else { return }
    SFSpeechRecognizer.requestAuthorization { _ in }
  }

  func reply(_ id: String, _ text: String) {
    send(["id": id, "reply": text])
    if let task = background.removeValue(forKey: id) {
      UIApplication.shared.endBackgroundTask(task)
    }
  }

  private func send(_ payload: [String: Any]) {
    let session = WCSession.default
    guard session.activationState == .activated else { return }
    if session.isReachable {
      session.sendMessage(payload, replyHandler: nil) { _ in session.transferUserInfo(payload) }
    } else {
      session.transferUserInfo(payload)
    }
  }

  private func hear(_ id: String, _ audio: Data, _ history: [[String: String]]) {
    background[id] = UIApplication.shared.beginBackgroundTask { [weak self] in
      if let task = self?.background.removeValue(forKey: id) {
        UIApplication.shared.endBackgroundTask(task)
      }
    }
    guard SFSpeechRecognizer.authorizationStatus() == .authorized else {
      reply(id, "Telefonda T3 Code'u bir kez aç ve konuşma tanımaya izin ver.")
      return
    }
    guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "tr-TR")),
      recognizer.isAvailable
    else {
      reply(id, "Telefonda konuşma tanıma şu an kullanılamıyor.")
      return
    }
    self.recognizer = recognizer
    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("watch-\(UUID().uuidString).m4a")
    do { try audio.write(to: url) } catch {
      reply(id, "Sesi kaydedemedim.")
      return
    }
    let request = SFSpeechURLRecognitionRequest(url: url)
    request.shouldReportPartialResults = false
    var done = false
    recognizer.recognitionTask(with: request) { [weak self] result, error in
      DispatchQueue.main.async {
        guard let self, !done, result?.isFinal == true || error != nil else { return }
        done = true
        try? FileManager.default.removeItem(at: url)
        let text = result?.bestTranscription.formattedString ?? ""
        if text.isEmpty {
          self.reply(id, "Seni anlayamadım, tekrar söyler misin?")
          return
        }
        self.send(["id": id, "heard": text])
        let question: [String: Any] = ["id": id, "text": text, "history": history]
        if let listener = self.listener {
          listener(question)
        } else {
          self.pending.append(question)
        }
      }
    }
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    guard let id = message["id"] as? String, let audio = message["audio"] as? Data else { return }
    let history = message["history"] as? [[String: String]] ?? []
    DispatchQueue.main.async { self.hear(id, audio, history) }
  }

  func session(
    _ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?
  ) {
    DispatchQueue.main.async { self.requestSpeechPermission() }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  func sessionDidDeactivate(_ session: WCSession) {
    session.activate()
  }
}

public class T3WatchLinkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("T3WatchLink")
    Events("onQuestion")

    OnStartObserving {
      DispatchQueue.main.async {
        WatchLink.shared.listener = { [weak self] question in
          self?.sendEvent("onQuestion", question)
        }
      }
    }

    OnStopObserving {
      DispatchQueue.main.async { WatchLink.shared.listener = nil }
    }

    Function("reply") { (id: String, text: String) in
      DispatchQueue.main.async { WatchLink.shared.reply(id, text) }
    }
  }
}

public class T3WatchLinkAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    WatchLink.shared.activate()
    return true
  }

  public func applicationDidBecomeActive(_ application: UIApplication) {
    WatchLink.shared.requestSpeechPermission()
  }
}
