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

  /// True when the letters on a page are smeared. Blurring a sharp page again changes its edges a lot, and blurring a smeared page hardly does (Crete and others, 2007).
  static func isBlurry(_ image: CGImage) -> Bool {
    let side: CGFloat = 1000
    let limit = 0.4
    /// A page with next to nothing on it has no edges to judge.
    let fewestEdges = 0.7
    let scale = side / CGFloat(max(image.width, image.height))
    let (width, height) = (Int(CGFloat(image.width) * scale), Int(CGFloat(image.height) * scale))
    let edge = 8
    guard scale < 1, min(width, height) > edge * 4 else { return false }
    guard let canvas = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
    canvas.interpolationQuality = .medium
    canvas.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let data = canvas.data else { return false }
    let dots = [UInt8](UnsafeRawBufferPointer(start: data, count: width * height))

    /// How much blur there is along the rows or the columns, from 0 to 1, or nil without enough edges.
    func blur(step: Int, length: Int, lineStep: Int, lines: Int) -> Double? {
      let reach = 4
      var (before, lost) = (0, 0.0)
      for line in edge..<(lines - edge) {
        let start = line * lineStep
        var sum = (0..<(reach * 2 + 1)).reduce(0) { $0 + Int(dots[start + ($1 + edge - reach - 1) * step]) }
        for place in edge..<(length - edge) {
          let (dot, last) = (Int(dots[start + place * step]), Int(dots[start + (place - 1) * step]))
          let next = sum + Int(dots[start + (place + reach) * step]) - Int(dots[start + (place - reach - 1) * step])
          let change = abs(dot - last)
          before += change
          lost += max(0, Double(change) - Double(abs(next - sum)) / Double(reach * 2 + 1))
          sum = next
        }
      }
      let count = (lines - edge * 2) * (length - edge * 2)
      return Double(before) / Double(count) < fewestEdges ? nil : 1 - lost / Double(before)
    }
    let found = [blur(step: 1, length: width, lineStep: width, lines: height), blur(step: width, length: height, lineStep: 1, lines: width)].compactMap { $0 }
    return (found.max() ?? 0) > limit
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

  /// Covers lines of text with their translation, in the color of the paper around them.
  static func patch(_ source: URL, to output: URL, with patches: [PatchRecord]) throws {
    let page = try load(source)
    let size = CGSize(width: page.width, height: page.height)
    let whole = CIImage(cgImage: page)
    let picture = redraw(UIImage(cgImage: page), size: size) { canvas in
      UIGraphicsPushContext(canvas)
      for patch in patches {
        let box = patch.box.rect(in: size)
        let paper = lightest(of: whole, in: CGRect(x: box.minX, y: size.height - box.maxY, width: box.width, height: box.height))
        canvas.setFillColor(paper.cgColor)
        canvas.fill(box.insetBy(dx: -box.height * 0.05, dy: 0))
        var light: CGFloat = 1
        paper.getWhite(&light, alpha: nil)
        write(patch.text, in: box, color: light > 0.5 ? .black : .white)
      }
      UIGraphicsPopContext()
    }
    try save(picture, to: output)
  }

  /// The paper is the brightest part of an area with text on it. On dark paper that's the text, so a mostly dark area takes its darkest part.
  private static func lightest(of image: CIImage, in area: CGRect) -> UIColor {
    func color(_ filter: CIFilter) -> [UInt8]? {
      filter.setValue(image, forKey: kCIInputImageKey)
      filter.setValue(CIVector(cgRect: area.intersection(image.extent)), forKey: kCIInputExtentKey)
      guard let output = filter.outputImage else { return nil }
      var dot = [UInt8](repeating: 255, count: 4)
      context.render(output, toBitmap: &dot, rowBytes: 4, bounds: CGRect(origin: output.extent.origin, size: CGSize(width: 1, height: 1)), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB))
      return dot
    }
    guard let average = color(CIFilter.areaAverage() as CIFilter) else { return .white }
    let isLight = average[0..<3].reduce(0) { $0 + Int($1) } > 3 * 110
    let dot = color((isLight ? CIFilter.areaMaximum() : CIFilter.areaMinimum()) as CIFilter) ?? average
    return UIColor(red: CGFloat(dot[0]) / 255, green: CGFloat(dot[1]) / 255, blue: CGFloat(dot[2]) / 255, alpha: 1)
  }

  /// Fits text in a box, over several lines if that lets it be larger.
  private static func write(_ text: String, in box: CGRect, color: UIColor) {
    let smallest: CGFloat = 6
    var size = box.height
    while size > smallest {
      let fits = (text as NSString).boundingRect(with: CGSize(width: box.width, height: .greatestFiniteMagnitude), options: [.usesLineFragmentOrigin], attributes: [.font: UIFont.systemFont(ofSize: size)], context: nil)
      let longest = text.split(separator: " ").map { (String($0) as NSString).size(withAttributes: [.font: UIFont.systemFont(ofSize: size)]).width }.max() ?? 0
      if fits.height <= box.height * 1.1, longest <= box.width { break }
      size *= 0.94
    }
    (text as NSString).draw(with: box, options: [.usesLineFragmentOrigin], attributes: [.font: UIFont.systemFont(ofSize: size), .foregroundColor: color], context: nil)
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
