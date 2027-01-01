import CoreText
import UIKit

/// Writes pages as a PDF: the picture, with its words drawn invisibly on top so the file can be searched.
enum PdfWriter {
  private static let pointsPerMm: CGFloat = 72 / 25.4
  private static let a4 = CGSize(width: 210 * pointsPerMm, height: 297 * pointsPerMm)
  private static let letter = CGSize(width: 612, height: 792)
  private static let cardWidth: CGFloat = 85.6 * pointsPerMm
  private static let passportWidth: CGFloat = 125 * pointsPerMm
  private static let cardRatio: CGFloat = 85.6 / 53.98

  static func write(_ options: PdfOptions) throws {
    guard let output = options.output, !options.pages.isEmpty else { throw ScanKitError("There are no pages to share.") }
    var info: [String: Any] = [kCGPDFContextCreator as String: "ScanLantern", kCGPDFContextTitle as String: options.title]
    if let password = options.password, !password.isEmpty {
      info[kCGPDFContextUserPassword as String] = password
      info[kCGPDFContextOwnerPassword as String] = password
      info[kCGPDFContextEncryptionKeyLength as String] = 128
    }
    let format = UIGraphicsPDFRendererFormat()
    format.documentInfo = info

    var failure: Error?
    let data = UIGraphicsPDFRenderer(bounds: CGRect(origin: .zero, size: a4), format: format).pdfData { pdf in
      do {
        if options.cards { try drawCards(options.pages, in: pdf) } else { try drawPages(options.pages, in: pdf) }
      } catch { failure = error }
    }
    if let failure { throw failure }
    try data.write(to: output, options: [.atomic, .completeFileProtection])
  }

  private static func drawPages(_ pages: [PdfPageRecord], in pdf: UIGraphicsPDFRendererContext) throws {
    for page in pages {
      try autoreleasepool {
        let image = try picture(of: page)
        let width = image.size.width > image.size.height ? a4.height : a4.width
        let size = CGSize(width: width, height: width * image.size.height / image.size.width)
        pdf.beginPage(withBounds: CGRect(origin: .zero, size: size), pageInfo: [:])
        draw(page, image, in: CGRect(origin: .zero, size: size), on: pdf.cgContext)
      }
    }
  }

  /// Front and back under each other, at the size they have in your hand.
  private static func drawCards(_ pages: [PdfPageRecord], in pdf: UIGraphicsPDFRendererContext) throws {
    let margin: CGFloat = 60
    let gap: CGFloat = 36
    let sheet = Locale.current.measurementSystem == .us ? letter : a4
    var top = CGFloat.infinity
    for page in pages {
      try autoreleasepool {
        let image = try picture(of: page)
        let ratio = image.size.width / image.size.height
        let isCard = abs(max(ratio, 1 / ratio) - cardRatio) < 0.12
        let longSide = isCard ? cardWidth : passportWidth
        let size = ratio >= 1 ? CGSize(width: longSide, height: longSide / ratio) : CGSize(width: longSide * ratio, height: longSide)
        if top + size.height > sheet.height - margin {
          pdf.beginPage(withBounds: CGRect(origin: .zero, size: sheet), pageInfo: [:])
          top = margin
        }
        draw(page, image, in: CGRect(x: (sheet.width - size.width) / 2, y: top, width: size.width, height: size.height), on: pdf.cgContext)
        top += size.height + gap
      }
    }
  }

  private static func picture(of page: PdfPageRecord) throws -> UIImage {
    guard let url = page.picture, let image = UIImage(contentsOfFile: url.path) else { throw ScanKitError("A page's picture is missing.") }
    return image
  }

  private static func draw(_ page: PdfPageRecord, _ image: UIImage, in frame: CGRect, on canvas: CGContext) {
    image.draw(in: frame)
    canvas.saveGState()
    canvas.setTextDrawingMode(.invisible)
    for word in page.words { draw(word, in: frame, on: canvas) }
    canvas.restoreGState()
  }

  private static func draw(_ word: WordRecord, in frame: CGRect, on canvas: CGContext) {
    let textShare: CGFloat = 0.8
    let box = CGRect(x: frame.minX + word.x * frame.width, y: frame.minY + word.y * frame.height, width: word.w * frame.width, height: word.h * frame.height)
    guard box.width > 0, box.height > 0 else { return }
    let font = CTFontCreateWithName("Helvetica" as CFString, box.height * textShare, nil)
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: word.text + " ", attributes: [.font: font]))
    let natural = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth(line))
    guard natural > 0 else { return }
    // The canvas counts down from the top, and text counts up, so the letters are flipped back.
    canvas.textMatrix = CGAffineTransform(scaleX: box.width / natural, y: -1)
    canvas.textPosition = CGPoint(x: box.minX, y: box.maxY - box.height * (1 - textShare))
    CTLineDraw(line, canvas)
  }
}
