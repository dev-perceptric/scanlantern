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

  /// Finds the sheet of paper in a photo and straightens it. A photo without a clear sheet stays as it is.
  static func flatten(_ image: CGImage) -> CGImage {
    let minConfidence: Float = 0.8
    let minArea: CGFloat = 0.15
    let request = VNDetectDocumentSegmentationRequest()
    try? VNImageRequestHandler(cgImage: image).perform([request])
    guard let sheet = request.results?.first, sheet.confidence >= minConfidence,
      sheet.boundingBox.width * sheet.boundingBox.height >= minArea
    else { return image }

    let width = CGFloat(image.width)
    let height = CGFloat(image.height)
    let place = { (point: CGPoint) in CGPoint(x: point.x * width, y: point.y * height) }
    let filter = CIFilter.perspectiveCorrection()
    filter.inputImage = CIImage(cgImage: image)
    filter.topLeft = place(sheet.topLeft)
    filter.topRight = place(sheet.topRight)
    filter.bottomLeft = place(sheet.bottomLeft)
    filter.bottomRight = place(sheet.bottomRight)
    guard let output = filter.outputImage, let straight = context.createCGImage(output, from: output.extent) else { return image }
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

  /// The page as people see and share it. Black boxes and the signature become part of the picture.
  static func render(_ options: RenderOptions) throws {
    guard let source = options.source, let output = options.output else { throw ScanKitError("The page has no picture.") }
    let page = filtered(try load(source), by: options.filter)
    let size = CGSize(width: page.width, height: page.height)
    let picture = redraw(UIImage(cgImage: page), size: size) { canvas in
      canvas.setFillColor(UIColor.black.cgColor)
      options.marks.forEach { canvas.fill($0.rect(in: size).integral) }
      if let signature = options.signature { draw(signature, on: canvas, size: size) }
    }
    try save(picture, to: output)
  }

  private static func draw(_ signature: SignatureRecord, on canvas: CGContext, size: CGSize) {
    let ink = UIColor(red: 0.06, green: 0.12, blue: 0.35, alpha: 1)
    let lineShare: CGFloat = 0.02
    let box = signature.box.rect(in: size)
    canvas.setStrokeColor(ink.cgColor)
    canvas.setLineWidth(max(2, min(box.width, box.height) * lineShare * 2))
    canvas.setLineCap(.round)
    canvas.setLineJoin(.round)
    for stroke in signature.strokes {
      let points = stroke.map { CGPoint(x: box.minX + $0.x * box.width, y: box.minY + $0.y * box.height) }
      guard let first = points.first else { continue }
      canvas.move(to: first)
      if points.count == 1 { canvas.addLine(to: first) }
      points.dropFirst().forEach { canvas.addLine(to: $0) }
      canvas.strokePath()
    }
  }
}
