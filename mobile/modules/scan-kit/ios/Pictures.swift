import CoreImage
import CoreImage.CIFilterBuiltins
import ImageIO
import UIKit
import Vision

/// Loading, straightening, cleaning up and saving page pictures.
enum Pictures {
  static let longestSide: CGFloat = 3000
  private static let quality: CGFloat = 0.85
  private static let context = CIContext()

  /// Opens a picture upright and no larger than we need. Works for HEIC too.
  static func load(_ url: URL) throws -> CGImage {
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: longestSide
    ]
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    else { throw ScanKitError("This picture can't be opened.") }
    return image
  }

  /// Saves without the photo's location or other details. iOS encrypts the file while the phone is locked.
  static func save(_ image: UIImage, to url: URL) throws {
    guard let data = image.jpegData(compressionQuality: quality) else { throw ScanKitError("This picture can't be saved.") }
    try data.write(to: url, options: [.atomic, .completeFileProtection])
  }

  static func redraw(_ image: UIImage, size: CGSize, then extra: (CGContext) -> Void = { _ in }) -> UIImage {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    return UIGraphicsImageRenderer(size: size, format: format).image { renderer in
      UIColor.white.setFill()
      renderer.fill(CGRect(origin: .zero, size: size))
      image.draw(in: CGRect(origin: .zero, size: size))
      extra(renderer.cgContext)
    }
  }

  static func shrink(_ image: UIImage) -> UIImage {
    let pixels = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
    let factor = min(1, longestSide / max(pixels.width, pixels.height))
    return redraw(image, size: CGSize(width: (pixels.width * factor).rounded(), height: (pixels.height * factor).rounded()))
  }

  /// Finds the sheet of paper in a photo. Its corners go around from the top left, as shares of the photo from the top left. Nil without a clear sheet.
  static func sheet(in image: CGImage) -> [CGPoint]? {
    let minConfidence: Float = 0.8
    let minArea: CGFloat = 0.15
    let request = VNDetectDocumentSegmentationRequest()
    try? VNImageRequestHandler(cgImage: image).perform([request])
    guard let sheet = request.results?.first, sheet.confidence >= minConfidence,
      sheet.boundingBox.width * sheet.boundingBox.height >= minArea
    else { return nil }
    return [sheet.topLeft, sheet.topRight, sheet.bottomRight, sheet.bottomLeft].map { CGPoint(x: $0.x, y: 1 - $0.y) }
  }

  /// Cuts a sheet out by its corners and straightens it.
  static func crop(_ image: CGImage, to corners: [CGPoint]) throws -> CGImage {
    guard corners.count == 4 else { throw ScanKitError("A page needs four corners.") }
    let places = corners.map { CGPoint(x: $0.x * CGFloat(image.width), y: (1 - $0.y) * CGFloat(image.height)) }
    let filter = CIFilter.perspectiveCorrection()
    filter.inputImage = CIImage(cgImage: image)
    filter.topLeft = places[0]
    filter.topRight = places[1]
    filter.bottomRight = places[2]
    filter.bottomLeft = places[3]
    guard let output = filter.outputImage, output.extent.width >= 1, output.extent.height >= 1, let straight = context.createCGImage(output, from: output.extent) else { throw ScanKitError("This page can't be cropped that way.") }
    return straight
  }

  static func turnRight(_ image: CGImage) -> UIImage {
    let turned = UIImage(cgImage: image, scale: 1, orientation: .right)
    return redraw(turned, size: CGSize(width: image.height, height: image.width))
  }

  static func filtered(_ image: CGImage, by name: String) -> CGImage {
    guard name != "original" else { return image }
    let input = CIImage(cgImage: image)
    let enhancer = CIFilter.documentEnhancer()
    enhancer.inputImage = input
    enhancer.amount = 1
    var output = enhancer.outputImage ?? input
    if name == "gray" || name == "ink" {
      let mono = CIFilter.photoEffectMono()
      mono.inputImage = output
      output = mono.outputImage ?? output
    }
    if name == "ink" {
      let threshold = CIFilter.colorThresholdOtsu()
      threshold.inputImage = output
      output = threshold.outputImage ?? output
    }
    return context.createCGImage(output, from: input.extent) ?? image
  }

  /// The page as people see and share it. Black boxes, signatures and text become part of the picture.
  static func render(_ options: RenderOptions) throws {
    guard let source = options.source, let output = options.output else { throw ScanKitError("The page has no picture.") }
    let page = filtered(try load(source), by: options.filter)
    let size = CGSize(width: page.width, height: page.height)
    let picture = redraw(UIImage(cgImage: page), size: size) { canvas in
      canvas.setFillColor(UIColor.black.cgColor)
      options.marks.forEach { canvas.fill($0.rect(in: size).integral) }
      for item in options.items {
        if item.type == "text" { write(item, on: canvas, size: size) } else { draw(item, on: canvas, size: size) }
      }
    }
    try save(picture, to: output)
  }

  /// Writes the same line all over a copy of the page, so it's hard to use for anything else.
  static func stamp(_ source: URL, to output: URL, text: String) throws {
    let page = try load(source)
    let size = CGSize(width: page.width, height: page.height)
    let letters = max(size.width, size.height) / 42
    let font = UIFont.systemFont(ofSize: letters, weight: .semibold)
    // A pale edge keeps the line visible on dark pages.
    let style: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: ink.withAlphaComponent(0.3), .strokeColor: UIColor.white.withAlphaComponent(0.25), .strokeWidth: -2]
    let line = text as NSString
    let step = CGSize(width: line.size(withAttributes: style).width + letters * 3, height: letters * 5)
    let reach = hypot(size.width, size.height) / 2
    let picture = redraw(UIImage(cgImage: page), size: size) { canvas in
      canvas.translateBy(x: size.width / 2, y: size.height / 2)
      canvas.rotate(by: -.pi / 7)
      UIGraphicsPushContext(canvas)
      for (row, y) in stride(from: -reach, to: reach, by: step.height).enumerated() {
        for x in stride(from: -reach - (row % 2 == 0 ? 0 : step.width / 2), to: reach, by: step.width) { line.draw(at: CGPoint(x: x, y: y), withAttributes: style) }
      }
      UIGraphicsPopContext()
    }
    try save(picture, to: output)
  }

  private static let ink = UIColor(red: 0.06, green: 0.12, blue: 0.35, alpha: 1)

  /// Typed text, as large as its box allows.
  private static func write(_ item: ItemRecord, on canvas: CGContext, size: CGSize) {
    let box = item.box.rect(in: size)
    let sideways = item.turn % 2 == 1
    let room = sideways ? CGSize(width: box.height, height: box.width) : box.size
    let sample: CGFloat = 100
    let natural = (item.text as NSString).size(withAttributes: [.font: UIFont.systemFont(ofSize: sample)])
    guard natural.width > 0, natural.height > 0 else { return }
    let fontSize = sample * min(room.width / natural.width, room.height / natural.height)
    canvas.saveGState()
    canvas.translateBy(x: box.midX, y: box.midY)
    canvas.rotate(by: CGFloat(item.turn) * .pi / 2)
    UIGraphicsPushContext(canvas)
    (item.text as NSString).draw(at: CGPoint(x: -room.width / 2, y: -natural.height * fontSize / sample / 2), withAttributes: [.font: UIFont.systemFont(ofSize: fontSize), .foregroundColor: ink])
    UIGraphicsPopContext()
    canvas.restoreGState()
  }

  private static func draw(_ drawing: ItemRecord, on canvas: CGContext, size: CGSize) {
    let lineShare: CGFloat = 0.02
    let box = drawing.box.rect(in: size)
    canvas.setStrokeColor(ink.cgColor)
    canvas.setLineWidth(max(2, min(box.width, box.height) * lineShare * 2))
    canvas.setLineCap(.round)
    canvas.setLineJoin(.round)
    for stroke in drawing.strokes {
      let points = stroke.map { CGPoint(x: box.minX + $0.x * box.width, y: box.minY + $0.y * box.height) }
      guard let first = points.first else { continue }
      canvas.move(to: first)
      if points.count == 1 { canvas.addLine(to: first) }
      points.dropFirst().forEach { canvas.addLine(to: $0) }
      canvas.strokePath()
    }
  }
}
