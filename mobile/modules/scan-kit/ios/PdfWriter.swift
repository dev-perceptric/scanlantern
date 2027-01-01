import CoreText
import UIKit

/// A PDF in the making. UIKit's own renderer gives every page the size of the first, so this one sets each page's size itself.
private final class PdfFile {
  let cgContext: CGContext
  private let data = NSMutableData()
  private var isOnPage = false
  private var isOpen = true

  init(info: [String: Any]) throws {
    guard let consumer = CGDataConsumer(data: data), let context = CGContext(consumer: consumer, mediaBox: nil, info as CFDictionary) else { throw ScanKitError("The PDF couldn't be made.") }
    cgContext = context
    UIGraphicsPushContext(context)
  }

  /// After an error, the drawing target still has to go back.
  deinit { if isOpen { UIGraphicsPopContext() } }

  func beginPage(_ size: CGSize) {
    endPage()
    var box = CGRect(origin: .zero, size: size)
    cgContext.beginPDFPage([kCGPDFContextMediaBox as String: Data(bytes: &box, count: MemoryLayout<CGRect>.size)] as CFDictionary)
    isOnPage = true
    // UIKit counts down from the top, and a PDF counts up from the bottom.
    cgContext.translateBy(x: 0, y: size.height)
    cgContext.scaleBy(x: 1, y: -1)
  }

  func finished() -> Data {
    endPage()
    UIGraphicsPopContext()
    isOpen = false
    cgContext.closePDF()
    return data as Data
  }

  private func endPage() {
    if isOnPage { cgContext.endPDFPage() }
    isOnPage = false
  }
}

/// Writes pages as a PDF: the picture, with its words drawn invisibly on top so the file can be searched.
enum PdfWriter {
  private static let pointsPerMm: CGFloat = 72 / 25.4
  private static let a4 = CGSize(width: 210 * pointsPerMm, height: 297 * pointsPerMm)
  private static let letter = CGSize(width: 612, height: 792)
  private static let cardWidth: CGFloat = 85.6 * pointsPerMm
  private static let passportWidth: CGFloat = 125 * pointsPerMm
  private static let cardRatio: CGFloat = 85.6 / 53.98

  static func write(_ options: PdfOptions) throws {
    guard let output = options.output, !options.pages.isEmpty || options.report != nil else { throw ScanKitError("There are no pages to share.") }
    var info: [String: Any] = [kCGPDFContextCreator as String: "ScanLantern", kCGPDFContextTitle as String: options.title]
    if let password = options.password, !password.isEmpty {
      info[kCGPDFContextUserPassword as String] = password
      info[kCGPDFContextOwnerPassword as String] = password
      info[kCGPDFContextEncryptionKeyLength as String] = 128
    }
    let pdf = try PdfFile(info: info)
    if let report = options.report { draw(report, in: pdf) }
    if options.cards { try drawCards(options, in: pdf) } else { try drawPages(options, in: pdf) }
    let data = pdf.finished()
    try data.write(to: output, options: [.atomic, .completeFileProtection])
  }

  private static func drawPages(_ options: PdfOptions, in pdf: PdfFile) throws {
    for (index, page) in options.pages.enumerated() {
      try autoreleasepool {
        let image = try picture(of: page, small: options.small)
        let wide = image.size.width > image.size.height
        var sheet = CGSize(width: wide ? a4.height : a4.width, height: 0)
        sheet.height = sheet.width * image.size.height / image.size.width
        if options.paper != "fit" {
          let paper = options.paper == "letter" ? letter : a4
          sheet = wide ? CGSize(width: paper.height, height: paper.width) : paper
        }
        let scale = min(sheet.width / image.size.width, sheet.height / image.size.height)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        pdf.beginPage(sheet)
        draw(page, image, in: CGRect(x: (sheet.width - size.width) / 2, y: (sheet.height - size.height) / 2, width: size.width, height: size.height), on: pdf.cgContext)
        if options.numbers { number("\(index + 1) / \(options.pages.count)", on: sheet, in: pdf.cgContext) }
      }
    }
  }

  /// Front and back under each other, at the size they have in your hand.
  private static func drawCards(_ options: PdfOptions, in pdf: PdfFile) throws {
    let margin: CGFloat = 60
    let gap: CGFloat = 36
    let sheet = Locale.current.measurementSystem == .us ? letter : a4
    var top = CGFloat.infinity
    for page in options.pages {
      try autoreleasepool {
        let image = try picture(of: page, small: options.small)
        let ratio = image.size.width / image.size.height
        let isCard = abs(max(ratio, 1 / ratio) - cardRatio) < 0.12
        let longSide = isCard ? cardWidth : passportWidth
        let size = ratio >= 1 ? CGSize(width: longSide, height: longSide / ratio) : CGSize(width: longSide * ratio, height: longSide)
        if top + size.height > sheet.height - margin {
          pdf.beginPage(sheet)
          top = margin
        }
        draw(page, image, in: CGRect(x: (sheet.width - size.width) / 2, y: top, width: size.width, height: size.height), on: pdf.cgContext)
        top += size.height + gap
      }
    }
  }

  /// The page's number at the bottom, on a pale ground so it can be read over anything.
  private static func number(_ text: String, on sheet: CGSize, in canvas: CGContext) {
    let style: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 10), .foregroundColor: UIColor.darkGray]
    let size = (text as NSString).size(withAttributes: style)
    let place = CGRect(x: (sheet.width - size.width) / 2, y: sheet.height - size.height - 14, width: size.width, height: size.height)
    canvas.setFillColor(UIColor.white.withAlphaComponent(0.85).cgColor)
    canvas.fill(place.insetBy(dx: -6, dy: -2))
    (text as NSString).draw(at: place.origin, withAttributes: style)
  }

  /// A list with amounts, on as many pages as it needs.
  private static func draw(_ report: ReportRecord, in pdf: PdfFile) {
    let sheet = Locale.current.measurementSystem == .us ? letter : a4
    let margin: CGFloat = 54
    let amountShare: CGFloat = 0.4
    let width = sheet.width - margin * 2
    var top = CGFloat.infinity
    func write(_ text: String, size: CGFloat, strong: Bool, x: CGFloat, width: CGFloat, right: Bool = false) -> CGFloat {
      let paragraph = NSMutableParagraphStyle()
      paragraph.alignment = right ? .right : .left
      let style: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: size, weight: strong ? .semibold : .regular), .foregroundColor: UIColor.black, .paragraphStyle: paragraph]
      let box = (text as NSString).boundingRect(with: CGSize(width: width, height: .greatestFiniteMagnitude), options: [.usesLineFragmentOrigin], attributes: style, context: nil)
      (text as NSString).draw(with: CGRect(x: x, y: top, width: width, height: box.height.rounded(.up)), options: [.usesLineFragmentOrigin], attributes: style, context: nil)
      return box.height
    }
    func newPage() {
      pdf.beginPage(sheet)
      top = margin
    }
    newPage()
    top += write(report.title, size: 24, strong: true, x: margin, width: width) + 4
    top += write(report.subtitle, size: 12, strong: false, x: margin, width: width) + 20
    for row in report.rows {
      if top > sheet.height - margin - 40 { newPage() }
      if row.strong { top += 10 }
      let amount = row.right.isEmpty ? 0 : width * amountShare
      let left = write(row.left, size: row.strong ? 13 : 11, strong: row.strong, x: margin, width: width - amount - (amount > 0 ? 12 : 0))
      let right = amount > 0 ? write(row.right, size: row.strong ? 13 : 11, strong: row.strong, x: margin + width - amount, width: amount, right: true) : 0
      top += max(left, right) + 5
      pdf.cgContext.setFillColor(UIColor(white: 0.8, alpha: 1).cgColor)
      pdf.cgContext.fill(CGRect(x: margin, y: top, width: width, height: 0.5))
      top += 5
    }
  }

  private static func picture(of page: PdfPageRecord, small: Bool) throws -> UIImage {
    guard let url = page.picture, let image = UIImage(contentsOfFile: url.path) else { throw ScanKitError("A page's picture is missing.") }
    guard small else { return image }
    let smallSide: CGFloat = 1500
    let scale = min(1, smallSide / max(image.size.width, image.size.height))
    let less = Pictures.redraw(image, size: CGSize(width: (image.size.width * scale).rounded(), height: (image.size.height * scale).rounded()))
    return less.jpegData(compressionQuality: 0.5).flatMap { UIImage(data: $0) } ?? less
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
