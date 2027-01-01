import Contacts
import ExpoModulesCore
import UIKit
import VisionKit

public final class ScanKitModule: Module {
  private var camera: CameraSession?
  private var watcher: CloudWatcher?
  private var contactForm: ContactForm?
  private var eventForm: EventForm?
  private var doors: (any NSObjectProtocol)?

  public func definition() -> ModuleDefinition {
    Name("ScanKit")
    Events("onCloudChange", "onDoor")

    OnStartObserving("onDoor") {
      self.doors = NotificationCenter.default.addObserver(forName: Doorway.opened, object: nil, queue: nil) { [weak self] _ in self?.sendEvent("onDoor") }
    }

    OnStopObserving("onDoor") {
      if let doors = self.doors { NotificationCenter.default.removeObserver(doors) }
      self.doors = nil
    }

    Function("takeDoors") { () -> [String] in
      Doorway.take()
    }

    AsyncFunction("setSearch") { (scans: [SearchRecord]) async throws in
      try await PhoneSearch.set(scans)
    }

    Function("helperState") { () -> String in
      Helper.state()
    }

    AsyncFunction("answer") { (text: String, question: String?) async throws -> [String: Any] in
      try await Helper.answer(text, question: question)
    }

    Function("hasCamera") { () -> Bool in
      VNDocumentCameraViewController.isSupported
    }

    /// Opens Apple's document camera. Returns the saved pages, or an empty list when the person cancels.
    AsyncFunction("scanPages") { (folder: URL, promise: Promise) in
      guard self.camera == nil else {
        promise.reject(ScanKitError("The camera is already open."))
        return
      }
      guard let screen = self.appContext?.utilities?.currentViewController() else {
        promise.reject(ScanKitError("The camera can't open right now."))
        return
      }
      MainActor.assumeIsolated {
        let session = CameraSession(folder: folder) { [weak self] result in
          self?.camera = nil
          switch result {
          case .success(let files): promise.resolve(files.map(\.absoluteString))
          case .failure(let error): promise.reject(error)
          }
        }
        self.camera = session
        let controller = VNDocumentCameraViewController()
        controller.delegate = session
        controller.modalPresentationStyle = .fullScreen
        screen.present(controller, animated: true)
      }
    }.runOnQueue(.main)

    /// Brings a photo in as a page: upright, straightened, and without its location. When it was cropped, the whole photo is kept too, and the corners are returned.
    AsyncFunction("importPhoto") { (source: URL, output: URL, whole: URL) -> [[String: Double]]? in
      let photo = try Pictures.load(source)
      guard let corners = Pictures.sheet(in: photo), let page = try? Pictures.crop(photo, to: corners) else {
        try Pictures.save(UIImage(cgImage: photo), to: output)
        return nil
      }
      try Pictures.save(UIImage(cgImage: photo), to: whole)
      try Pictures.save(UIImage(cgImage: page), to: output)
      return corners.map { ["x": $0.x, "y": $0.y] }
    }

    AsyncFunction("crop") { (source: URL, corners: [PointRecord], output: URL) in
      try Pictures.save(Pictures.shrink(UIImage(cgImage: try Pictures.crop(try Pictures.load(source), to: corners.map { CGPoint(x: $0.x, y: $0.y) }))), to: output)
    }

    /// Writes files into one locked backup.
    AsyncFunction("writeBackup") { (folder: URL, output: URL, password: String) in
      try Backup.write(folder, to: output, password: password)
    }

    AsyncFunction("readBackup") { (source: URL, folder: URL, password: String) in
      try Backup.read(source, into: folder, password: password)
    }

    AsyncFunction("read") { (source: URL) -> [String: Any] in
      try Reader.read(try Pictures.load(source))
    }

    AsyncFunction("turnRight") { (source: URL, output: URL) in
      try Pictures.save(Pictures.turnRight(try Pictures.load(source)), to: output)
    }

    AsyncFunction("render") { (options: RenderOptions) in
      try Pictures.render(options)
    }

    AsyncFunction("stamp") { (source: URL, output: URL, text: String) in
      try Pictures.stamp(source, to: output, text: text)
    }

    AsyncFunction("patch") { (source: URL, output: URL, patches: [PatchRecord]) in
      try Pictures.patch(source, to: output, with: patches)
    }

    AsyncFunction("writeCode") { (text: String, output: URL) in
      try Codes.write(text, to: output)
    }

    AsyncFunction("joinWifi") { (network: String, password: String?) async throws in
      try await Codes.join(network: network, password: password)
    }

    AsyncFunction("askReminders") { () async throws -> Bool in
      try await Reminders.ask()
    }

    AsyncFunction("setReminders") { (reminders: [ReminderRecord]) async throws in
      try await Reminders.set(reminders)
    }

    /// Opens Apple's event form, filled in. Returns false when the person cancels.
    AsyncFunction("addEvent") { (event: EventRecord, promise: Promise) in
      guard self.eventForm == nil, let screen = self.appContext?.utilities?.currentViewController() else {
        promise.reject(ScanKitError("The calendar can't open right now."))
        return
      }
      MainActor.assumeIsolated {
        let form = EventForm { [weak self] saved in
          self?.eventForm = nil
          promise.resolve(saved)
        }
        self.eventForm = form
        form.show(event, over: screen)
      }
    }.runOnQueue(.main)

    AsyncFunction("writePdf") { (options: PdfOptions) in
      try PdfWriter.write(options)
    }

    AsyncFunction("pdfInfo") { (source: URL, password: String?) -> [String: Any] in
      try PdfReader.info(source, password: password)
    }

    AsyncFunction("pdfText") { (source: URL, password: String?) -> String in
      try PdfReader.text(source, password: password)
    }

    AsyncFunction("pdfPage") { (source: URL, index: Int, password: String?, output: URL) in
      try PdfReader.savePage(index, of: source, password: password, to: output)
    }

    /// Opens Apple's contact form, filled in. Returns false when the person cancels.
    AsyncFunction("addContact") { (vcard: String, promise: Promise) in
      guard self.contactForm == nil else {
        promise.reject(ScanKitError("The contact form is already open."))
        return
      }
      CNContactStore().requestAccess(for: .contacts) { allowed, _ in
        DispatchQueue.main.async {
          guard allowed else {
            promise.reject(ScanKitError("ScanLantern can't reach your contacts. Allow it in your iPhone's Settings, under Apps, or use Share contact instead."))
            return
          }
          guard let screen = self.appContext?.utilities?.currentViewController() else {
            promise.reject(ScanKitError("The contact form can't open right now."))
            return
          }
          do {
            let contact = try ContactForm.contact(from: vcard)
            let form = ContactForm { [weak self] saved in
              self?.contactForm = nil
              promise.resolve(saved)
            }
            self.contactForm = form
            form.show(contact, over: screen)
          } catch {
            promise.reject(ScanKitError("This contact can't be read."))
          }
        }
      }
    }.runOnQueue(.main)

    /// Empty before iOS 18.
    AsyncFunction("languages") { () async -> [[String: String]] in
      guard #available(iOS 18.0, *) else { return [] }
      return await Translator.languages()
    }

    AsyncFunction("translate") { (texts: [String], target: String) async throws -> [String] in
      guard #available(iOS 18.0, *) else { throw ScanKitError("Translation needs iOS 18 or later.") }
      guard let screen = await MainActor.run(body: { self.appContext?.utilities?.currentViewController() }) else { throw ScanKitError("The translator can't open right now.") }
      do {
        return try await Translator.translate(texts, to: target, over: screen)
      } catch {
        throw ScanKitError("Apple's translator couldn't do this one. The page may already be in that language, or the language isn't downloaded yet.")
      }
    }

    /// Files made in this folder from now on can't be read while the phone is locked.
    Function("protectFolder") { (folder: URL) in
      try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: folder.path)
    }

    // iCloud. Each call opens the folder again, because the person can sign out at any time.

    AsyncFunction("cloudReady") { () -> Bool in
      try CloudFolder.open() != nil
    }

    AsyncFunction("cloudList") { () -> [String] in
      try Self.cloud().list()
    }

    AsyncFunction("cloudRead") { (name: String) -> String in
      String(decoding: try Self.cloud().read(name), as: UTF8.self)
    }

    AsyncFunction("cloudWrite") { (name: String, text: String) in
      try Self.cloud().write(Data(text.utf8), to: name)
    }

    AsyncFunction("cloudPut") { (source: URL, name: String) in
      try Self.cloud().write(try Data(contentsOf: source), to: name)
    }

    AsyncFunction("cloudGet") { (name: String, output: URL) in
      try Self.cloud().read(name).write(to: output, options: [.atomic, .completeFileProtection])
    }

    AsyncFunction("cloudRemove") { (names: [String]) in
      try Self.cloud().remove(names)
    }

    AsyncFunction("cloudWatch") { (on: Bool) in
      MainActor.assumeIsolated {
        self.watcher?.stop()
        self.watcher = on ? CloudWatcher { [weak self] in self?.sendEvent("onCloudChange") } : nil
      }
    }.runOnQueue(.main)
  }

  private static func cloud() throws -> CloudFolder {
    guard let folder = try CloudFolder.open() else { throw ScanKitError("iCloud isn't available on this iPhone right now.") }
    return folder
  }
}

/// Listens to the document camera and saves what it took.
@MainActor
private final class CameraSession: NSObject, VNDocumentCameraViewControllerDelegate {
  private let folder: URL
  private let finish: (Result<[URL], Error>) -> Void

  init(folder: URL, finish: @escaping (Result<[URL], Error>) -> Void) {
    self.folder = folder
    self.finish = finish
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
    let result = Result<[URL], Error> {
      try (0..<scan.pageCount).map { index in
        try autoreleasepool {
          // The number keeps the pages in order if the app is closed before they reach a scan.
          let file = folder.appendingPathComponent(String(format: "%04d-", index) + UUID().uuidString + ".jpg")
          try Pictures.save(Pictures.shrink(scan.imageOfPage(at: index)), to: file)
          return file
        }
      }
    }
    controller.dismiss(animated: true) { self.finish(result) }
  }

  func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
    controller.dismiss(animated: true) { self.finish(.success([])) }
  }

  func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
    controller.dismiss(animated: true) { self.finish(.failure(error)) }
  }
}
