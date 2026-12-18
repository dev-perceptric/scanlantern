"""Internal file scan service. Only the web app talks to it, on the private Docker network.

POST /scan   body: the file bytes, with Content-Length. Saved to a temp file and scanned from disk. Header X-File-Name: the file name (URL-encoded). Returns JSON.
GET  /health engine status.
"""
import hashlib
import json
import logging
import os
import tempfile
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import magic

from checks import extension, is_pdf, looks_like_office, name_findings, office_findings, pdf_findings, verdict, Finding, INFO
from engines import EngineDown, ImageModel, Yara, clam_scan, clam_version

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("filescan")

MB = 1024 * 1024
MAX_BYTES = int(os.environ.get("MAX_FILE_BYTES", str(2048 * MB)))
# PDF, Office and image checks read the whole file, so they only run on files up to this size.
DEEP_LIMIT = int(os.environ.get("DEEP_CHECK_BYTES", str(100 * MB)))
READ_CHUNK = MB
TMP_DIR = os.environ.get("TMP_DIR") or tempfile.gettempdir()
PORT = int(os.environ.get("PORT", "8080"))
SLOTS = threading.BoundedSemaphore(int(os.environ.get("SCAN_SLOTS", "4")))
MAGIC_BYTES = 2 * 1024 * 1024

yara_rules = Yara()
images = ImageModel()


def file_hashes(path: str) -> dict:
    sums = {"sha256": hashlib.sha256(), "sha1": hashlib.sha1(), "md5": hashlib.md5()}
    with open(path, "rb") as handle:
        for piece in iter(lambda: handle.read(READ_CHUNK), b""):
            for digest in sums.values():
                digest.update(piece)
    return {key: digest.hexdigest() for key, digest in sums.items()}


def deep_findings(data: bytes, name: str, mime: str) -> list:
    """PDF, Office and image checks. They need the whole file in memory."""
    found = []
    if is_pdf(data):
        found += pdf_findings(data)
    if looks_like_office(mime, data):
        try:
            found += office_findings(data, name)
        except Exception as error:  # a broken Office file shouldn't stop the scan
            found.append(Finding("office.unreadable", "office", INFO, "Office file couldn't be fully read", str(error)[:200]))
    found += images.scan(data, mime)
    return found


def scan(path: str, name: str) -> dict:
    started = time.monotonic()
    size = os.path.getsize(path)
    with open(path, "rb") as handle:
        head = handle.read(MAGIC_BYTES)
    mime = magic.from_buffer(head, mime=True) if size else "application/x-empty"
    kind = magic.from_buffer(head) if size else "empty"
    findings = clam_scan(path)
    findings += yara_rules.scan(path, size)
    findings += name_findings(name, mime)
    if size <= DEEP_LIMIT:
        with open(path, "rb") as handle:
            findings += deep_findings(handle.read(), name, mime)
    else:
        findings.append(Finding("file.large", "file", INFO, "Large file: some checks skipped", f"Files over {DEEP_LIMIT // MB} MB get the virus, YARA and name checks. PDF, Office and image checks run on smaller files."))
    return {
        "verdict": verdict(findings),
        "findings": [f.json() for f in findings],
        "file": {
            "name": name, "extension": extension(name), "size": size, "mime": mime, "kind": kind[:200], **file_hashes(path),
        },
        "engines": {"clamav": clam_version(), "yara_rules": yara_rules.count, "image_model": images.session is not None},
        "took_ms": int((time.monotonic() - started) * 1000),
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "filescan"

    def reply(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path != "/health":
            return self.reply(404, {"error": "not found"})
        version = clam_version()
        ok = not version.startswith("down")
        self.reply(200 if ok else 503, {"ok": ok, "clamav": version, "yara_rules": yara_rules.count, "image_model": images.session is not None})

    def do_POST(self) -> None:
        if self.path != "/scan":
            return self.reply(404, {"error": "not found"})
        length = int(self.headers.get("Content-Length") or "-1")
        if length < 0 or length > MAX_BYTES:
            return self.reply(413, {"error": f"file must be 0 to {MAX_BYTES} bytes"})
        name = urllib.parse.unquote(self.headers.get("X-File-Name", ""))[:255]
        handle, path = tempfile.mkstemp(dir=TMP_DIR, prefix="scan-")
        try:
            with os.fdopen(handle, "wb") as out:
                left = length
                while left > 0:
                    piece = self.rfile.read(min(READ_CHUNK, left))
                    if not piece:
                        return self.reply(400, {"error": "the upload ended early"})
                    out.write(piece)
                    left -= len(piece)
            with SLOTS:
                try:
                    self.reply(200, scan(path, name))
                except EngineDown as error:
                    self.reply(503, {"error": str(error)})
                except Exception as error:
                    log.exception("scan failed")
                    self.reply(500, {"error": f"scan failed: {type(error).__name__}"})
        finally:
            os.unlink(path)

    def log_message(self, fmt: str, *args) -> None:
        log.info("%s %s", self.address_string(), fmt % args)


if __name__ == "__main__":
    threading.Thread(target=yara_rules.keep_fresh, daemon=True).start()
    ThreadingHTTPServer.daemon_threads = True
    log.info("filescan on :%d", PORT)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
