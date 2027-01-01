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

// A signature is drawn and a date is typed, each inside its box.
options.marks = []
options.filter = "original"
var typed = ItemRecord()
typed.type = "text"
typed.box = box(0.1, 0.8, 0.5, 0.05)
typed.text = "Seen 14 March"
options.items = [typed]
try Pictures.render(options)
let filled = wordRecords(try Reader.read(try Pictures.load(file("hidden.jpg"))))
check(filled.first { $0.text == "Seen" }.map { $0.y > 0.78 && $0.y < 0.84 && $0.x < 0.15 } ?? false, "typed text lands in its box: \(joined(filled))")
typed.box = box(0.5, 0.2, 0.05, 0.5)
typed.turn = 1
options.items = [typed]
try Pictures.render(options)
let upright = wordRecords(try Reader.read(Pictures.turnRight(Pictures.turnRight(Pictures.turnRight(try Pictures.load(file("hidden.jpg"))).cgImage!).cgImage!).cgImage!))
check(joined(upright).contains("14 March"), "turned text reads right when the page is turned back: \(joined(upright))")
options.items = []
options.marks = [hide]
options.filter = "clean"
try Pictures.render(options)

// Cropping: the top half keeps the heading and loses the number.
let top = try Pictures.crop(try Pictures.load(file("source.jpg")), to: [CGPoint(x: 0, y: 0), CGPoint(x: 1, y: 0), CGPoint(x: 1, y: 0.4), CGPoint(x: 0, y: 0.4)])
let cropped = wordRecords(try Reader.read(top))
check(abs(top.width - 1000) < 8 && abs(top.height - 560) < 8, "a crop has the size of its corners: \(top.width) by \(top.height)")
check(joined(cropped).contains("RENTAL") && !joined(cropped).contains("9012"), "a crop keeps what's inside it: \(joined(cropped))")
if let heading, let after = cropped.first(where: { $0.text == "RENTAL" }) { check(abs(after.y * 0.4 - heading.y) < 0.01 && abs(after.x - heading.x) < 0.01, "a crop puts things where the app expects them") }

// A backup opens with its password only.
let packed = file("packed")
try FileManager.default.createDirectory(at: packed, withIntermediateDirectories: true)
try Data("the scans".utf8).write(to: packed.appendingPathComponent("scans.json"))
try FileManager.default.copyItem(at: file("source.jpg"), to: packed.appendingPathComponent("one.jpg"))
do { try Backup.write(packed, to: file("all.scanlantern"), password: "longer pass 1") } catch { check(false, "a backup is written: \(error)") }
let inside = (try? Data(contentsOf: file("all.scanlantern"))) ?? Data()
check(!inside.isEmpty && inside.range(of: Data("the scans".utf8)) == nil, "a backup can't be read without its password")
check((try? Backup.read(file("all.scanlantern"), into: file("wrong"), password: "no")) == nil, "a wrong password doesn't open a backup")
do {
  try Backup.read(file("all.scanlantern"), into: file("unpacked"), password: "longer pass 1")
  check((try? String(contentsOf: file("unpacked/scans.json"), encoding: .utf8)) == "the scans" && (try? Data(contentsOf: file("unpacked/one.jpg"))) == (try? Data(contentsOf: file("source.jpg"))), "a backup comes back whole")
} catch { check(false, "a backup opens: \(error)") }
check((try? Backup.read(file("source.jpg"), into: file("other"), password: "x")) == nil, "another file isn't taken for a backup")
for password in ["pass word", "日本語のパスワード", String(repeating: "long ", count: 60)] {
  check((try? Backup.write(packed, to: file("any.scanlantern"), password: password)) != nil && (try? Backup.read(file("any.scanlantern"), into: file("any-\(password.count)"), password: password)) != nil, "any kind of password works (\(password.count) letters)")
}

// A copy mark covers the page, and leaves the text readable.
try Pictures.stamp(file("source.jpg"), to: file("stamped.jpg"), text: "Copy for Acme Bank only, 1 Jan 2027")
let stamped = try Pictures.load(file("stamped.jpg"))
check(stamped.width == 1000 && stamped.height == 1400, "a copy mark keeps the page's size")
check((try? Data(contentsOf: file("stamped.jpg"))) != (try? Data(contentsOf: file("source.jpg"))), "a copy mark changes the picture")
check(joined(wordRecords(try Reader.read(stamped))).contains("90123456"), "the page stays readable under a copy mark")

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
let shape = open?.page(at: 0)?.bounds(for: .mediaBox).size ?? .zero
check(abs(shape.height / max(shape.width, 1) - 1.4) < 0.01, "a PDF page has the shape of its scan: \(shape)")
var widePage = PdfPageRecord()
widePage.picture = file("wide.jpg")
try Pictures.redraw(blank, size: CGSize(width: 1400, height: 1000)).jpegData(compressionQuality: 0.8)?.write(to: file("wide.jpg"))
pdf.pages = [pdfPage, widePage]
pdf.output = file("mixed.pdf")
try PdfWriter.write(pdf)
let wideShape = PDFDocument(url: file("mixed.pdf"))?.page(at: 1)?.bounds(for: .mediaBox).size ?? .zero
check(wideShape.width > wideShape.height, "a wide page stays wide: \(wideShape)")
pdf.pages = [pdfPage, pdfPage]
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
check(try PdfReader.text(file("open.pdf"), password: nil).contains("RENTAL"), "the finished file's own text can be checked")
check(try !PdfReader.text(file("open.pdf"), password: nil).contains("90123456"), "the finished file's text has no blacked-out number")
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

// PDF options and the report page.
pdf.cards = false
pdf.report = ReportRecord()
pdf.report?.title = "Berlin trip"
pdf.report?.rows = (0..<60).map { index in
  var row = ReportRowRecord()
  row.left = "Receipt \(index)"
  row.right = "$1.00"
  return row
}
pdf.pages = [pdfPage]
pdf.paper = "letter"
pdf.numbers = true
pdf.output = file("report.pdf")
try PdfWriter.write(pdf)
let report = PDFDocument(url: file("report.pdf"))
let last = report?.page(at: (report?.pageCount ?? 1) - 1)
check((report?.pageCount ?? 0) >= 3, "a long report runs over several pages, with the receipts after it")
check((report?.string ?? "").contains("Berlin trip") && (report?.string ?? "").contains("Receipt 59"), "every receipt is in the report")
check(last.map { abs($0.bounds(for: .mediaBox).width - 612) < 1 && abs($0.bounds(for: .mediaBox).height - 792) < 1 } ?? false, "pages fit the chosen paper: \(last?.bounds(for: .mediaBox).size ?? .zero)")
check((last?.string ?? "").contains("1 / 1"), "pages get their number")
let sizeOf = { (name: String) in (try? Data(contentsOf: file(name)).count) ?? 0 }
pdf.report = nil
pdf.output = file("large.pdf")
try PdfWriter.write(pdf)
pdf.small = true
pdf.output = file("small.pdf")
try PdfWriter.write(pdf)
check(sizeOf("small.pdf") < sizeOf("large.pdf"), "the small PDF is smaller (\(sizeOf("small.pdf")) of \(sizeOf("large.pdf")) bytes)")

// A translation covers the old text.
var patch = PatchRecord()
patch.box = box(0.09, 0.09, 0.6, 0.06)
patch.text = "MIETVERTRAG"
try Pictures.patch(file("source.jpg"), to: file("translated.jpg"), with: [patch])
let translated = joined(wordRecords(try Reader.read(try Pictures.load(file("translated.jpg")))))
check(translated.contains("MIETVERTRAG") && !translated.contains("RENTAL") && translated.contains("90123456"), "a translation takes the place of the old text: \(translated)")

// Blurry pages are spotted, and sharp or empty ones aren't.
let letter = Pictures.redraw(blank, size: CGSize(width: 2100, height: 2970)) { canvas in
  UIGraphicsPushContext(canvas)
  UIColor.white.setFill()
  canvas.fill(CGRect(x: 0, y: 0, width: 2100, height: 2970))
  for line in 0..<40 { ("The tenant keeps the flat in good order and tells the owner \(line)" as NSString).draw(at: CGPoint(x: 150, y: 150 + line * 66), withAttributes: [.font: UIFont.systemFont(ofSize: 44), .foregroundColor: UIColor.black]) }
  UIGraphicsPopContext()
}.cgImage!
let smeared = { (by: Double) -> CGImage in
  let sharp = CIImage(cgImage: letter)
  return CIContext().createCGImage(sharp.clampedToExtent().applyingGaussianBlur(sigma: by), from: sharp.extent)!
}
check(!Pictures.isBlurry(letter) && !Pictures.isBlurry(smeared(1.5)), "a sharp page isn't called blurry")
check(Pictures.isBlurry(smeared(6)) && Pictures.isBlurry(smeared(10)), "a blurry page is spotted")
check(!Pictures.isBlurry(Pictures.redraw(blank, size: CGSize(width: 2100, height: 2970)).cgImage!), "an empty page isn't called blurry")

// A code we make can be read again.
try Codes.write("WIFI:T:WPA;S:Café;P:secret;;", to: file("code.png"))
let codeImage = CIImage(contentsOf: file("code.png"))!
let readBack = CIDetector(ofType: CIDetectorTypeQRCode, context: nil)?.features(in: codeImage).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
check(readBack == ["WIFI:T:WPA;S:Café;P:secret;;"], "a code we make can be read: \(readBack ?? [])")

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
