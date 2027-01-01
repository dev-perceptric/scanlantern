// Runs the page tools in the simulator on a made-up page. Started by run.sh.
import CoreImage
import PDFKit
import UIKit
import Vision

var failures = 0
func check(_ ok: Bool, _ what: String) {
  print(ok ? "ok: \(what)" : "FAILED: \(what)")
  if !ok { failures += 1 }
}

let folder = FileManager.default.temporaryDirectory.appendingPathComponent("scan-kit-\(UUID().uuidString)")
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
let file = { (name: String) in folder.appendingPathComponent(name) }

func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> BoxRecord {
  var box = BoxRecord()
  box.x = x; box.y = y; box.w = w; box.h = h
  return box
}

func wordRecords(_ read: [String: Any]) -> [WordRecord] {
  (read["words"] as? [[String: Any]] ?? []).map { item in
    var word = WordRecord()
    word.text = item["text"] as? String ?? ""
    word.line = item["line"] as? Int ?? 0
    word.x = Double(item["x"] as? CGFloat ?? 0)
    word.y = Double(item["y"] as? CGFloat ?? 0)
    word.w = Double(item["w"] as? CGFloat ?? 0)
    word.h = Double(item["h"] as? CGFloat ?? 0)
    return word
  }
}
let joined = { (words: [WordRecord]) in words.map(\.text).joined(separator: " ") }

// A page with a heading near the top and a number in the middle.
let size = CGSize(width: 1000, height: 1400)
let blank = UIGraphicsImageRenderer(size: CGSize(width: 1, height: 1)).image { _ in }
let page = Pictures.redraw(blank, size: size) { canvas in
  UIGraphicsPushContext(canvas)
  UIColor.white.setFill()
  canvas.fill(CGRect(origin: .zero, size: size))
  let font: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 54), .foregroundColor: UIColor.black]
  ("RENTAL AGREEMENT" as NSString).draw(at: CGPoint(x: 100, y: 140), withAttributes: font)
  ("Account 90123456" as NSString).draw(at: CGPoint(x: 100, y: 700), withAttributes: font)
  UIGraphicsPopContext()
}
try Pictures.save(page, to: file("source.jpg"))

let words = wordRecords(try Reader.read(try Pictures.load(file("source.jpg"))))
check(joined(words).contains("RENTAL AGREEMENT"), "reads the heading: \(joined(words))")
let heading = words.first { $0.text == "RENTAL" }
let number = words.first { $0.text.contains("90123456") }
check(heading.map { $0.y > 0.08 && $0.y < 0.16 && $0.x < 0.2 } ?? false, "places the heading from the top left")
check(number.map { $0.x > 0.25 && $0.y > 0.45 && $0.y < 0.56 } ?? false, "gives the number its own box")

let maker = CIFilter(name: "CIQRCodeGenerator")!
maker.setValue(Data("https://example.com/maria".utf8), forKey: "inputMessage")
let qr = UIImage(cgImage: CIContext().createCGImage(maker.outputImage!.transformed(by: CGAffineTransform(scaleX: 10, y: 10)), from: maker.outputImage!.extent.applying(CGAffineTransform(scaleX: 10, y: 10)))!)
let qrPage = Pictures.redraw(blank, size: size) { canvas in
  UIGraphicsPushContext(canvas)
  UIColor.white.setFill()
  canvas.fill(CGRect(origin: .zero, size: size))
  qr.draw(in: CGRect(x: 100, y: 1000, width: 300, height: 300))
  UIGraphicsPopContext()
}
try Pictures.save(qrPage, to: file("qr.jpg"))
// Shows whether a failure comes from the picture, the simulator or the app.
let qrPicture = try Pictures.load(file("qr.jpg"))
let plainFinds = CIDetector(ofType: CIDetectorTypeQRCode, context: nil)?.features(in: CIImage(cgImage: qrPicture)).compactMap { ($0 as? CIQRCodeFeature)?.messageString } ?? []
print("note: Core Image finds \(plainFinds)")
for revision in VNDetectBarcodesRequest.supportedRevisions {
  let request = VNDetectBarcodesRequest()
  request.revision = revision
  do {
    try VNImageRequestHandler(cgImage: qrPicture).perform([request])
    print("note: Vision revision \(revision) finds \((request.results ?? []).map { "\($0.payloadStringValue ?? "nothing") at \($0.boundingBox)" })")
  } catch { print("note: Vision revision \(revision) fails: \(error)") }
}
let codes = try Reader.read(try Pictures.load(file("qr.jpg")))["codes"] as? [[String: Any]] ?? []
let corner = codes.first.map { ($0["x"] as? CGFloat ?? 0, $0["y"] as? CGFloat ?? 0) }
check(codes.first?["value"] as? String == "https://example.com/maria", "reads a code on the page")
check(corner.map { abs($0.0 - 0.1) < 0.05 && abs($0.1 - 1000.0 / 1400) < 0.05 } ?? false, "places the code from the top left: \(String(describing: corner))")

var options = RenderOptions()
options.source = file("source.jpg")
options.output = file("hidden.jpg")
let hide = number.map { box($0.x - 0.01, $0.y - 0.01, $0.w + 0.02, $0.h + 0.02) } ?? box(0, 0.45, 1, 0.1)
options.marks = [hide]
for filter in ["original", "gray", "ink", "clean"] {
  options.filter = filter
  try Pictures.render(options)
  let after = joined(wordRecords(try Reader.read(try Pictures.load(file("hidden.jpg")))))
  check(after.contains("RENTAL") && !after.contains("9012"), "\(filter): the number is gone from the picture: \(after)")
}

var pdfPage = PdfPageRecord()
pdfPage.picture = file("hidden.jpg")
pdfPage.words = words.filter { !$0.text.contains("90123456") }
var pdf = PdfOptions()
pdf.pages = [pdfPage, pdfPage]
pdf.output = file("open.pdf")
pdf.title = "Rental agreement"
try PdfWriter.write(pdf)
let open = PDFDocument(url: file("open.pdf"))
check(open?.pageCount == 2, "one PDF page for each scan")
check(open?.string?.contains("RENTAL") == true, "the PDF can be searched: \(open?.string ?? "nothing")")
check(open?.string?.contains("9012") == false, "the hidden number isn't in the PDF text")
if let first = open?.page(at: 0), let found = open?.findString("RENTAL", withOptions: []).first {
  let place = found.bounds(for: first)
  let height = first.bounds(for: .mediaBox).height
  check(place.midY > height * 0.8 && place.minX < 120, "the searchable text sits on top of the printed word: \(place)")
}

pdf.password = "longer pass 1"
pdf.output = file("locked.pdf")
try PdfWriter.write(pdf)
let locked = PDFDocument(url: file("locked.pdf"))
check(locked?.isLocked == true, "a password locks the PDF")
check(locked?.unlock(withPassword: "wrong") == false, "a wrong password stays out")
check(locked?.unlock(withPassword: "longer pass 1") == true, "the right password opens it")

let info = try PdfReader.info(file("open.pdf"), password: nil)
check(info["pages"] as? Int == 2 && info["locked"] as? Bool == false, "a PDF says how many pages it has")
try PdfReader.savePage(0, of: file("open.pdf"), password: nil, to: file("from-pdf.jpg"))
let fromPdf = wordRecords(try Reader.read(try Pictures.load(file("from-pdf.jpg"))))
check(fromPdf.first { $0.text == "RENTAL" }.map { $0.y < 0.2 && $0.x < 0.2 } ?? false, "a PDF page opens upright and readable: \(joined(fromPdf))")
check(try PdfReader.info(file("locked.pdf"), password: "wrong")["locked"] as? Bool == true, "a locked PDF says so")
check((try? PdfReader.savePage(0, of: file("locked.pdf"), password: nil, to: file("no.jpg"))) == nil, "a locked PDF doesn't open without its password")
try PdfReader.savePage(0, of: file("locked.pdf"), password: "longer pass 1", to: file("unlocked.jpg"))
check(joined(wordRecords(try Reader.read(try Pictures.load(file("unlocked.jpg"))))).contains("RENTAL"), "a locked PDF opens with its password")
let sideways = PDFDocument(url: file("open.pdf"))
sideways?.page(at: 0)?.rotation = 90
sideways?.write(to: file("sideways.pdf"))
try PdfReader.savePage(0, of: file("sideways.pdf"), password: nil, to: file("sideways.jpg"))
let wide = try Pictures.load(file("sideways.jpg"))
check(wide.width > wide.height, "a turned PDF page keeps its turn")
check(joined(wordRecords(try Reader.read(Pictures.turnRight(Pictures.turnRight(Pictures.turnRight(wide).cgImage!).cgImage!).cgImage!))).contains("RENTAL"), "a turned PDF page still has all its content")

let card = Pictures.redraw(blank, size: CGSize(width: 1012, height: 638))
try Pictures.save(card, to: file("card.jpg"))
var cardPage = PdfPageRecord()
cardPage.picture = file("card.jpg")
pdf.pages = [cardPage, cardPage]
pdf.password = nil
pdf.cards = true
pdf.output = file("card.pdf")
try PdfWriter.write(pdf)
check(PDFDocument(url: file("card.pdf"))?.pageCount == 1, "front and back share one sheet")

let turned = Pictures.turnRight(try Pictures.load(file("source.jpg")))
check(turned.size == CGSize(width: 1400, height: 1000), "a turned page swaps its sides")

// The iCloud folder's file handling, on an ordinary folder.
let cloud = try CloudFolder(url: folder.appendingPathComponent("cloud"))
try cloud.write(Data("one".utf8), to: "a~1.json")
try cloud.write(Data("two".utf8), to: "a~1.json")
check(String(decoding: try cloud.read("a~1.json"), as: UTF8.self) == "two", "iCloud files can be saved, replaced and read")
try Data().write(to: cloud.url.appendingPathComponent(".b~2.json.icloud"))
check(try cloud.list().sorted() == ["a~1.json", "b~2.json"], "files that aren't downloaded yet are listed by their real name")
check((try? cloud.read("b~2.json")) == nil, "a file that isn't here yet is an error, so sync tries again later")
try cloud.remove(["a~1.json", "never-there.jpg"])
check((try? cloud.read("a~1.json")) == nil, "iCloud files can be removed, even when another phone was first")

try FileManager.default.removeItem(at: folder)
exit(failures == 0 ? 0 : 1)
