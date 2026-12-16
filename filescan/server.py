"""Internal file scan service. Only the web app talks to it, on the private Docker network.

POST /scan   body: the file bytes. Header X-File-Name: the file name (URL-encoded). Returns JSON.
GET  /health engine status.
"""
import hashlib
import json
import logging
import os
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import magic

from checks import extension, is_pdf, looks_like_office, name_findings, office_findings, pdf_findings, verdict, Finding, INFO
from engines import EngineDown, ImageModel, Yara, clam_scan, clam_version

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("filescan")

MAX_BYTES = int(os.environ.get("MAX_FILE_BYTES", str(100 * 1024 * 1024)))
PORT = int(os.environ.get("PORT", "8080"))
SLOTS = threading.BoundedSemaphore(int(os.environ.get("SCAN_SLOTS", "4")))
MAGIC_BYTES = 2 * 1024 * 1024

yara_rules = Yara()
images = ImageModel()


def scan(data: bytes, name: str) -> dict:
    started = time.monotonic()
    mime = magic.from_buffer(data[:MAGIC_BYTES], mime=True) if data else "application/x-empty"
    kind = magic.from_buffer(data[:MAGIC_BYTES]) if data else "empty"
    findings = clam_scan(data)
    findings += yara_rules.scan(data)
    findings += name_findings(name, mime)
    if is_pdf(data):
        findings += pdf_findings(data)
    if looks_like_office(mime, data):
        try:
            findings += office_findings(data, name)
        except Exception as error:  # a broken Office file shouldn't stop the scan
            findings.append(Finding("office.unreadable", "office", INFO, "Office file couldn't be fully read", str(error)[:200]))
    findings += images.scan(data, mime)
    return {
        "verdict": verdict(findings),
        "findings": [f.json() for f in findings],
        "file": {
            "name": name, "extension": extension(name), "size": len(data), "mime": mime, "kind": kind[:200],
            "sha256": hashlib.sha256(data).hexdigest(), "sha1": hashlib.sha1(data).hexdigest(), "md5": hashlib.md5(data).hexdigest(),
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
        data = self.rfile.read(length)
        name = urllib.parse.unquote(self.headers.get("X-File-Name", ""))[:255]
        with SLOTS:
            try:
                self.reply(200, scan(data, name))
            except EngineDown as error:
                self.reply(503, {"error": str(error)})
            except Exception as error:
                log.exception("scan failed")
                self.reply(500, {"error": f"scan failed: {type(error).__name__}"})

    def log_message(self, fmt: str, *args) -> None:
        log.info("%s %s", self.address_string(), fmt % args)


if __name__ == "__main__":
    threading.Thread(target=yara_rules.keep_fresh, daemon=True).start()
    ThreadingHTTPServer.daemon_threads = True
    log.info("filescan on :%d", PORT)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
