"""File checks that need no outside engine: file type, risky names, PDF actions and Office macros."""
import re
import zlib
from dataclasses import dataclass, asdict

MALICIOUS = "malicious"
RISKY = "risky"
INFO = "info"

EXEC_MIMES = {
    "application/x-dosexec", "application/x-msdownload", "application/vnd.microsoft.portable-executable",
    "application/x-executable", "application/x-elf", "application/x-sharedlib", "application/x-pie-executable",
    "application/x-mach-binary", "application/x-msi",
}
EXEC_EXTS = {"exe", "dll", "sys", "scr", "com", "cpl", "msi", "bin", "elf", "so", "dylib", "o", "efi", "ocx", "drv", "run", "appimage"}
SCRIPT_EXTS = {"bat", "cmd", "js", "jse", "vbs", "vbe", "wsf", "ps1", "hta", "lnk", "jar", "scr", "exe", "com", "msi", "pif", "reg"}
DOC_EXTS = {"pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "rtf", "txt", "jpg", "jpeg", "png", "gif", "zip", "csv", "mp3", "mp4"}

ZIP = "application/zip"
OLE = {"application/x-ole-storage", "application/cdfv2", "application/vnd.ms-office"}
EXPECTED = {
    "jpg": {"image/jpeg"}, "jpeg": {"image/jpeg"}, "png": {"image/png"}, "gif": {"image/gif"}, "webp": {"image/webp"},
    "bmp": {"image/bmp", "image/x-ms-bmp"}, "pdf": {"application/pdf"}, "zip": {ZIP},
    "docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP},
    "xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ZIP},
    "pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation", ZIP},
    "doc": {"application/msword"} | OLE, "xls": {"application/vnd.ms-excel"} | OLE, "ppt": {"application/vnd.ms-powerpoint"} | OLE,
    "mp4": {"video/mp4"}, "mp3": {"audio/mpeg"}, "gz": {"application/gzip", "application/x-gzip"},
}
OFFICE_HINTS = ("msword", "ms-excel", "ms-powerpoint", "officedocument", "ole-storage", "cdfv2", "ms-office", "rtf", "vnd.ms-")

MAX_PDF_STREAMS = 300
MAX_INFLATED = 4 * 1024 * 1024
PDF_NAME = re.compile(rb"/([A-Za-z0-9#]{1,40})")
PDF_STREAM = re.compile(rb"stream\r?\n(.*?)endstream", re.S)
HEX_ESCAPE = re.compile(rb"#([0-9A-Fa-f]{2})")


@dataclass(frozen=True)
class Finding:
    code: str
    engine: str
    level: str
    name: str
    detail: str = ""

    def json(self) -> dict:
        return asdict(self)


def extension(name: str) -> str:
    base = name.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
    return base.rsplit(".", 1)[-1].lower() if "." in base.strip(".") else ""


def name_findings(name: str, mime: str) -> list:
    found = []
    base = name.rsplit("/", 1)[-1].rsplit("\\", 1)[-1].lower().strip()
    parts = [p for p in base.split(".") if p]
    ext = extension(name)
    if len(parts) >= 3 and parts[-1] in SCRIPT_EXTS and parts[-2] in DOC_EXTS:
        found.append(Finding("file.double-extension", "file", RISKY, "Hidden program extension", f"The name {base} ends in .{parts[-1]} but looks like a .{parts[-2]} file."))
    if mime in EXEC_MIMES and ext not in EXEC_EXTS:
        found.append(Finding("file.disguised-program", "file", RISKY, "Program hiding as another file type", f"The file is a program ({mime}) but its name ends in .{ext or 'nothing'}."))
    elif ext in EXPECTED and mime not in EXPECTED[ext] and mime != "application/octet-stream":
        found.append(Finding("file.type-mismatch", "file", INFO, "File type doesn't match its name", f"The name ends in .{ext} but the content is {mime}."))
    return found


def _pdf_names(blob: bytes) -> set:
    return {HEX_ESCAPE.sub(lambda m: bytes([int(m.group(1), 16)]), raw).decode("latin-1") for raw in PDF_NAME.findall(blob)}


def is_pdf(data: bytes) -> bool:
    return b"%PDF-" in data[:1024]


def pdf_findings(data: bytes) -> list:
    names = _pdf_names(data)
    for count, match in enumerate(PDF_STREAM.finditer(data)):
        if count >= MAX_PDF_STREAMS:
            break
        try:
            names |= _pdf_names(zlib.decompressobj().decompress(match.group(1), MAX_INFLATED))
        except zlib.error:
            continue
    found = []
    if names & {"JavaScript", "JS"}:
        found.append(Finding("pdf.javascript", "pdf", RISKY, "PDF runs JavaScript", "The PDF has JavaScript, which is often used to attack PDF readers."))
    if "Launch" in names:
        found.append(Finding("pdf.launch", "pdf", RISKY, "PDF can start a program", "The PDF has a Launch action that can open other programs or files."))
    if names & {"OpenAction", "AA"}:
        found.append(Finding("pdf.auto-action", "pdf", INFO, "PDF does something when opened", "Common in normal PDFs. Worth a look together with other findings."))
    if "EmbeddedFile" in names:
        found.append(Finding("pdf.embedded-file", "pdf", INFO, "PDF carries another file", "The PDF has a file attached inside it."))
    return found


def looks_like_office(mime: str, data: bytes) -> bool:
    if any(hint in mime for hint in OFFICE_HINTS):
        return True
    return mime == ZIP and (b"word/" in data[:65536] or b"xl/" in data[:65536] or b"ppt/" in data[:65536])


def office_findings(data: bytes, name: str) -> list:
    from oletools.olevba import VBA_Parser  # heavy import, only for Office files

    parser = VBA_Parser(name or "file", data=data)
    try:
        if not parser.detect_vba_macros():
            return []
        results = parser.analyze_macros() or []
    finally:
        parser.close()
    auto = sorted({keyword for kind, keyword, _ in results if kind == "AutoExec"})
    shady = sorted({keyword for kind, keyword, _ in results if kind == "Suspicious"})
    found = [Finding("office.macros", "office", INFO, "Office file has macros", "Macros are small programs inside the file.")]
    if auto:
        found.append(Finding("office.macro-autorun", "office", RISKY, "Macro runs when the file opens", "Starts on: " + ", ".join(auto[:5])))
    if shady:
        found.append(Finding("office.macro-suspicious", "office", RISKY, "Macro uses risky commands", "Uses: " + ", ".join(shady[:6])))
    return found


def clam_level(signature: str) -> str:
    return RISKY if signature.startswith(("Heuristics.", "PUA.")) else MALICIOUS


def yara_level(score: int) -> str:
    return MALICIOUS if score >= 75 else RISKY


def verdict(findings: list) -> str:
    levels = {f.level for f in findings}
    if MALICIOUS in levels:
        return MALICIOUS
    return RISKY if RISKY in levels else "clean"
