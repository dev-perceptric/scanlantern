import CoreImage
import CoreImage.CIFilterBuiltins
import EventKit
import EventKitUI
import ExpoModulesCore
import NetworkExtension
import UIKit

/// Making codes, and acting on the ones you scan.
enum Codes {
  private static let side: CGFloat = 1024

  /// Draws a QR code with sharp squares and a white edge, which cameras need to find it.
  static func write(_ text: String, to output: URL) throws {
    let filter = CIFilter.qrCodeGenerator()
    filter.message = Data(text.utf8)
    filter.correctionLevel = "M"
    guard let code = filter.outputImage, let image = CIContext().createCGImage(code, from: code.extent) else { throw ScanKitError("This is too long for a code. Try a shorter text.") }
    let edge: CGFloat = 4
    let dot = (side / (CGFloat(image.width) + edge * 2)).rounded(.down)
    let size = dot * (CGFloat(image.width) + edge * 2)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    let picture = UIGraphicsImageRenderer(size: CGSize(width: size, height: size), format: format).image { renderer in
      UIColor.white.setFill()
      renderer.fill(CGRect(x: 0, y: 0, width: size, height: size))
      renderer.cgContext.interpolationQuality = .none
      UIImage(cgImage: image).draw(in: CGRect(x: dot * edge, y: dot * edge, width: dot * CGFloat(image.width), height: dot * CGFloat(image.width)))
    }
    guard let data = picture.pngData() else { throw ScanKitError("This code can't be saved.") }
    try data.write(to: output, options: .atomic)
  }

  /// Asks iOS to join a network. iOS shows its own question first.
  static func join(network: String, password: String?) async throws {
    let wifi = password.map { NEHotspotConfiguration(ssid: network, passphrase: $0, isWEP: false) } ?? NEHotspotConfiguration(ssid: network)
    do {
      try await NEHotspotConfigurationManager.shared.apply(wifi)
    } catch {
      let failure = error as NSError
      guard failure.domain == NEHotspotConfigurationErrorDomain else { throw error }
      switch NEHotspotConfigurationError(rawValue: failure.code) {
      case .alreadyAssociated, .userDenied: return
      default: throw ScanKitError("Your iPhone couldn't join this network. Check that it's close by, or copy the password and join in Settings.")
      }
    }
  }
}

struct EventRecord: Record {
  @Field var title: String = ""
  /// Milliseconds since 1970.
  @Field var start: Double = 0
  @Field var end: Double = 0
  @Field var allDay: Bool = false
  @Field var place: String?
  @Field var notes: String?
}

/// Apple's own form for a new event. It needs no permission, because the app never sees the calendar.
@MainActor
final class EventForm: NSObject, EKEventEditViewDelegate {
  private let finish: (Bool) -> Void

  init(finish: @escaping (Bool) -> Void) {
    self.finish = finish
  }

  func show(_ details: EventRecord, over screen: UIViewController) {
    let store = EKEventStore()
    if #available(iOS 17.0, *) { return present(details, from: store, over: screen) }
    // Older versions show an empty calendar list without permission.
    store.requestAccess(to: .event) { _, _ in
      DispatchQueue.main.async { self.present(details, from: store, over: screen) }
    }
  }

  private func present(_ details: EventRecord, from store: EKEventStore, over screen: UIViewController) {
    let event = EKEvent(eventStore: store)
    event.title = details.title
    event.startDate = Date(timeIntervalSince1970: details.start / 1000)
    event.endDate = Date(timeIntervalSince1970: details.end / 1000)
    event.isAllDay = details.allDay
    event.location = details.place
    event.notes = details.notes
    let form = EKEventEditViewController()
    form.eventStore = store
    form.event = event
    form.editViewDelegate = self
    screen.present(form, animated: true)
  }

  nonisolated func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
    MainActor.assumeIsolated {
      controller.dismiss(animated: true) { self.finish(action == .saved) }
    }
  }
}
