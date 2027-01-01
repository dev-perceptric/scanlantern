import UIKit
import Vision

/// Reads the words and codes on a page, on the phone itself.
enum Reader {
  static func read(_ image: CGImage) throws -> [String: Any] {
    let codes = VNDetectBarcodesRequest()
    #if targetEnvironment(simulator)
    // The newest code reader needs a real iPhone's chip and finds nothing in the simulator.
    if let oldest = VNDetectBarcodesRequest.supportedRevisions.min() { codes.revision = oldest }
    #endif
    var text = textRequest(corrected: true)
    try VNImageRequestHandler(cgImage: image).perform([text, codes])

    // Spelling correction breaks the "<<<" lines on passports and ID cards, so those pages are read again without it.
    let hasIdLines = (text.results ?? []).contains { line in
      let string = line.topCandidates(1).first?.string ?? ""
      return string.contains("<<") || string.contains("«")
    }
    if hasIdLines {
      text = textRequest(corrected: false)
      try VNImageRequestHandler(cgImage: image).perform([text])
    }

    return [
      "width": image.width,
      "height": image.height,
      "blurry": Pictures.isBlurry(image),
      "words": (text.results ?? []).enumerated().flatMap { index, line in words(in: line, number: index) },
      "codes": (codes.results ?? []).compactMap { code -> [String: Any]? in
        guard let value = code.payloadStringValue else { return nil }
        let format = code.symbology.rawValue.replacingOccurrences(of: "VNBarcodeSymbology", with: "").lowercased()
        let box = code.boundingBox
        return ["value": value, "format": format, "x": box.minX, "y": 1 - box.maxY, "w": box.width, "h": box.height]
      }
    ]
  }

  private static func textRequest(corrected: Bool) -> VNRecognizeTextRequest {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = corrected
    request.automaticallyDetectsLanguage = true
    return request
  }

  private static func words(in line: VNRecognizedTextObservation, number: Int) -> [[String: Any]] {
    guard let best = line.topCandidates(1).first else { return [] }
    return best.string.split(separator: " ").map { part in
      // Without a box for the word, the whole line's box is used, so a black box can only ever hide too much.
      let box = (try? best.boundingBox(for: part.startIndex..<part.endIndex))??.boundingBox ?? line.boundingBox
      return [
        "text": String(part), "line": number,
        "x": box.minX, "y": 1 - box.maxY, "w": box.width, "h": box.height
      ]
    }
  }
}
