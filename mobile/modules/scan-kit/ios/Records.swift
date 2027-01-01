import ExpoModulesCore
import UIKit

// The same shapes as src/lib/types.ts. Boxes are 0 to 1 from the top left.

struct BoxRecord: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var w: Double = 0
  @Field var h: Double = 0

  func rect(in size: CGSize) -> CGRect {
    CGRect(x: x * size.width, y: y * size.height, width: w * size.width, height: h * size.height)
  }
}

struct PointRecord: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
}

struct SignatureRecord: Record {
  @Field var box: BoxRecord = BoxRecord()
  @Field var strokes: [[PointRecord]] = []
}

struct RenderOptions: Record {
  @Field var source: URL?
  @Field var output: URL?
  @Field var filter: String = "clean"
  @Field var marks: [BoxRecord] = []
  @Field var signature: SignatureRecord?
}

struct WordRecord: Record {
  @Field var text: String = ""
  @Field var line: Int = 0
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var w: Double = 0
  @Field var h: Double = 0
}

struct PdfPageRecord: Record {
  @Field var picture: URL?
  @Field var words: [WordRecord] = []
}

struct PdfOptions: Record {
  @Field var pages: [PdfPageRecord] = []
  @Field var output: URL?
  @Field var title: String = ""
  @Field var password: String?
  /** Puts cards on one sheet at their real size. */
  @Field var cards: Bool = false
}

final class ScanKitError: GenericException<String> {
  override var reason: String { param }
}
