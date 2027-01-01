import PDFKit
import UIKit

/// Opens PDFs the person picked, and turns their pages into pictures the rest of the app can work with.
enum PdfReader {
  /// Sharp enough to print. PDF sizes are in points, 72 to an inch.
  private static let sharpness: CGFloat = 300 / 72

  private static func open(_ source: URL, password: String?) throws -> PDFDocument {
    guard let document = PDFDocument(url: source) else { throw ScanKitError("This PDF can't be opened. It may be damaged.") }
    if document.isLocked, let password { document.unlock(withPassword: password) }
    return document
  }

  static func info(_ source: URL, password: String?) throws -> [String: Any] {
    let document = try open(source, password: password)
    return ["pages": document.pageCount, "locked": document.isLocked]
  }

  /// All text in the file, to check what someone else could copy out of it.
  static func text(_ source: URL, password: String?) throws -> String {
    let document = try open(source, password: password)
    guard !document.isLocked else { throw ScanKitError("This PDF can't be opened.") }
    return document.string ?? ""
  }

  static func savePage(_ index: Int, of source: URL, password: String?, to output: URL) throws {
    let document = try open(source, password: password)
    guard !document.isLocked, let page = document.page(at: index) else { throw ScanKitError("This page can't be opened.") }
    let bounds = page.bounds(for: .cropBox)
    let sideways = page.rotation % 180 != 0
    let paper = sideways ? CGSize(width: bounds.height, height: bounds.width) : bounds.size
    guard paper.width > 0, paper.height > 0 else { throw ScanKitError("This page is empty.") }
    let scale = min(sharpness, Pictures.longestSide / max(paper.width, paper.height))
    let size = CGSize(width: (paper.width * scale).rounded(), height: (paper.height * scale).rounded())
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    let picture = UIGraphicsImageRenderer(size: size, format: format).image { renderer in
      UIColor.white.setFill()
      renderer.fill(CGRect(origin: .zero, size: size))
      // PDFs count from the bottom of the page.
      renderer.cgContext.translateBy(x: 0, y: size.height)
      renderer.cgContext.scaleBy(x: scale, y: -scale)
      page.draw(with: .cropBox, to: renderer.cgContext)
    }
    try Pictures.save(picture, to: output)
  }
}
