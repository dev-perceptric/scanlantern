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

/// Something a person put on a page: "ink" with strokes, or "text".
struct ItemRecord: Record {
  @Field var type: String = "ink"
  @Field var box: BoxRecord = BoxRecord()
  @Field var strokes: [[PointRecord]] = []
  @Field var text: String = ""
  /// Quarter turns to the right.
  @Field var turn: Int = 0
}

struct RenderOptions: Record {
  @Field var source: URL?
  @Field var output: URL?
  @Field var filter: String = "clean"
  @Field var marks: [BoxRecord] = []
  @Field var items: [ItemRecord] = []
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

/// One line of a report: text on the left, an amount on the right.
struct ReportRowRecord: Record {
  @Field var left: String = ""
  @Field var right: String = ""
  @Field var strong: Bool = false
}

struct ReportRecord: Record {
  @Field var title: String = ""
  @Field var subtitle: String = ""
  @Field var rows: [ReportRowRecord] = []
}

/// Translated text and the place it covers.
struct PatchRecord: Record {
  @Field var box: BoxRecord = BoxRecord()
  @Field var text: String = ""
}

struct PdfOptions: Record {
  /// "fit" gives each page its own shape. "a4" and "letter" are paper sizes.
  @Field var paper: String = "fit"
  @Field var numbers: Bool = false
  /// Smaller pictures, for email.
  @Field var small: Bool = false
  /// Goes in front of the pages.
  @Field var report: ReportRecord?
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
