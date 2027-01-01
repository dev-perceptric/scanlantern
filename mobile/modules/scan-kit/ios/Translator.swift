import SwiftUI
import Translation
import UIKit

/// Translates with Apple's language models, which run on the phone. Apple only offers them through a SwiftUI view, so an invisible one does the work.
@available(iOS 18.0, *)
@MainActor
enum Translator {
  static func languages() async -> [[String: String]] {
    await LanguageAvailability().supportedLanguages.map { language in
      let code = language.minimalIdentifier
      return ["code": code, "name": Locale.current.localizedString(forIdentifier: code) ?? code]
    }
  }

  static func translate(_ texts: [String], to target: String, over screen: UIViewController) async throws -> [String] {
    var host: UIViewController?
    defer {
      host?.willMove(toParent: nil)
      host?.view.removeFromSuperview()
      host?.removeFromParent()
    }
    return try await withCheckedThrowingContinuation { continuation in
      let view = UIHostingController(rootView: TranslatorView(texts: texts, target: Locale.Language(identifier: target)) { continuation.resume(with: $0) })
      view.view.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
      view.view.backgroundColor = .clear
      view.view.accessibilityElementsHidden = true
      screen.addChild(view)
      screen.view.addSubview(view.view)
      view.didMove(toParent: screen)
      host = view
    }
  }
}

@available(iOS 18.0, *)
private struct TranslatorView: View {
  let texts: [String]
  let target: Locale.Language
  let finish: (Result<[String], Error>) -> Void
  @State private var started = false

  var body: some View {
    // Without a source, Apple works out the language, and asks the person when it can't.
    Color.clear.translationTask(source: nil, target: target) { session in
      guard !started else { return }
      started = true
      do {
        let requests = texts.enumerated().map { TranslationSession.Request(sourceText: $1, clientIdentifier: String($0)) }
        var answers = texts
        for answer in try await session.translations(from: requests) {
          if let id = answer.clientIdentifier, let index = Int(id) { answers[index] = answer.targetText }
        }
        finish(.success(answers))
      } catch {
        finish(.failure(error))
      }
    }
  }
}
