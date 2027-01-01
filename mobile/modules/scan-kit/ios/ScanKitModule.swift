import ExpoModulesCore
import UIKit
import VisionKit

public final class ScanKitModule: Module {
  private var camera: CameraSession?

  public func definition() -> ModuleDefinition {
    Name("ScanKit")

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

    /// Brings a photo in as a page: upright, straightened, and without its location.
    AsyncFunction("importPhoto") { (source: URL, output: URL) in
      try Pictures.save(UIImage(cgImage: Pictures.flatten(try Pictures.load(source))), to: output)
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

    AsyncFunction("writePdf") { (options: PdfOptions) in
      try PdfWriter.write(options)
    }

    /// Files made in this folder from now on can't be read while the phone is locked.
    Function("protectFolder") { (folder: URL) in
      try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: folder.path)
    }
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
          let file = folder.appendingPathComponent("\(UUID().uuidString).jpg")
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
