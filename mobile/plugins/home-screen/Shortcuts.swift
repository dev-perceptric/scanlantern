// Lets Siri, the Shortcuts app, iPhone search and the Action button start a scan. Added to the app by home-screen/index.js.
import AppIntents
internal import ScanKit

struct ScanDocument: AppIntent {
  static let title: LocalizedStringResource = "Scan a document"
  static let description = IntentDescription("Opens the camera to scan paper.")
  static let openAppWhenRun = true

  func perform() async throws -> some IntentResult {
    Doorway.open("camera")
    return .result()
  }
}

struct ScanCode: AppIntent {
  static let title: LocalizedStringResource = "Scan a code"
  static let description = IntentDescription("Opens the camera to read a QR code or barcode.")
  static let openAppWhenRun = true

  func perform() async throws -> some IntentResult {
    Doorway.open("codes")
    return .result()
  }
}

struct ScanShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(intent: ScanDocument(), phrases: ["Scan a document with \(.applicationName)", "Scan with \(.applicationName)"], shortTitle: "Scan a document", systemImageName: "camera.viewfinder")
    AppShortcut(intent: ScanCode(), phrases: ["Scan a code with \(.applicationName)"], shortTitle: "Scan a code", systemImageName: "qrcode.viewfinder")
  }
}
