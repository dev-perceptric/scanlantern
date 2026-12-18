"""Outside engines: ClamAV (through clamd), YARA rules and the image model."""
import glob
import io
import logging
import os
import socket
import struct
import threading
import time
import urllib.request
import zipfile

from checks import Finding, RISKY, clam_level, yara_level

log = logging.getLogger("filescan")

CLAMD_HOST = os.environ.get("CLAMD_HOST", "clamav")
CLAMD_PORT = int(os.environ.get("CLAMD_PORT", "3310"))
CLAMD_TIMEOUT = 900
CHUNK = 1024 * 1024

RULES_DIR = os.environ.get("RULES_DIR", "/rules")
RULES_URL = os.environ.get("YARA_RULES_URL", "https://github.com/YARAHQ/yara-forge/releases/latest/download/yara-forge-rules-core.zip")
RULES_EVERY = 7 * 24 * 3600
YARA_TIMEOUT = 60
YARA_SECONDS_PER_10MB = 1
MAX_YARA_MATCHES = 20

MODEL_PATH = os.environ.get("NSFW_MODEL", "/models/nsfw.onnx")
NSFW_THRESHOLD = float(os.environ.get("NSFW_THRESHOLD", "0.85"))
IMAGE_SIZE = 384
MAX_PIXELS = 40_000_000


class EngineDown(Exception):
    """An engine we need for a safe answer is not working."""


# ---------- ClamAV ----------

def _clamd(command: bytes, path: str = "") -> str:
    with socket.create_connection((CLAMD_HOST, CLAMD_PORT), timeout=CLAMD_TIMEOUT) as sock:
        sock.sendall(b"z" + command + b"\0")
        if command == b"INSTREAM":
            with open(path, "rb") as handle:
                for piece in iter(lambda: handle.read(CHUNK), b""):
                    sock.sendall(struct.pack("!L", len(piece)) + piece)
            sock.sendall(struct.pack("!L", 0))
        reply = b""
        while not reply.endswith(b"\0"):
            part = sock.recv(4096)
            if not part:
                break
            reply += part
    return reply.rstrip(b"\0").decode("utf-8", "replace")


def clam_version() -> str:
    try:
        return _clamd(b"VERSION")
    except OSError as error:
        return f"down: {error}"


def clam_scan(path: str) -> list:
    """Streams the file at path to clamd in 1 MB pieces, so big files never sit in memory."""
    try:
        reply = _clamd(b"INSTREAM", path)
    except OSError as error:
        raise EngineDown(f"virus engine is not reachable ({error})") from error
    if reply.endswith("OK"):
        return []
    if reply.endswith("FOUND"):
        signature = reply.split(": ", 1)[-1].rsplit(" ", 1)[0]
        return [Finding(f"virus.{signature}", "clamav", clam_level(signature), signature, "Matched a ClamAV signature.")]
    raise EngineDown(f"virus engine error: {reply[:200]}")


# ---------- YARA ----------

class Yara:
    def __init__(self) -> None:
        self.rules = None
        self.count = 0
        self.loaded_at = 0.0
        self.lock = threading.Lock()

    def _sources(self) -> list:
        return sorted(glob.glob(os.path.join(RULES_DIR, "**", "*.yar"), recursive=True))

    def _download(self) -> None:
        os.makedirs(os.path.join(RULES_DIR, "forge"), exist_ok=True)
        request = urllib.request.Request(RULES_URL, headers={"User-Agent": "ScanLantern-FileScan/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response:
            archive = zipfile.ZipFile(io.BytesIO(response.read()))
        name = next(n for n in archive.namelist() if n.endswith(".yar"))
        target = os.path.join(RULES_DIR, "forge", "yara-forge.yar")
        with open(target + ".new", "wb") as out:
            out.write(archive.read(name))
        os.replace(target + ".new", target)

    def load(self) -> None:
        import yara

        sources = self._sources()
        if not sources:
            self.rules, self.count = None, 0
            return
        rules = yara.compile(filepaths={f"r{i}": path for i, path in enumerate(sources)})
        count = sum(1 for _ in rules)
        with self.lock:
            self.rules, self.count, self.loaded_at = rules, count, time.time()
        log.info("yara: %d rules from %d files", count, len(sources))

    def refresh(self) -> None:
        try:
            self._download()
        except Exception as error:  # keep the rules we have
            log.warning("yara: download failed: %s", error)
        try:
            self.load()
        except Exception as error:
            log.warning("yara: compile failed, keeping old rules: %s", error)

    def keep_fresh(self) -> None:
        if not self._sources() and RULES_URL:
            self.refresh()
        else:
            self.load()
        while RULES_URL:
            time.sleep(RULES_EVERY)
            self.refresh()

    def scan(self, path: str, size: int) -> list:
        """Matches the rules against the file on disk. Big files get more time."""
        import yara

        rules = self.rules
        if rules is None:
            return []
        timeout = YARA_TIMEOUT + (size // (10 * CHUNK)) * YARA_SECONDS_PER_10MB
        try:
            matches = rules.match(filepath=path, timeout=timeout)
        except yara.TimeoutError:
            return [Finding("yara.timeout", "yara", "info", "Rule check ran out of time", f"The YARA rules didn't finish within {timeout} seconds.")]
        found = []
        for match in matches[:MAX_YARA_MATCHES]:
            score = int(match.meta.get("score", 60) or 60)
            about = str(match.meta.get("description", ""))[:300]
            found.append(Finding(f"yara.{match.rule}", "yara", yara_level(score), match.rule, about))
        return found


# ---------- Adult image check ----------

class ImageModel:
    def __init__(self) -> None:
        self.session = None
        if os.path.exists(MODEL_PATH):
            import onnxruntime

            options = onnxruntime.SessionOptions()
            options.intra_op_num_threads = 2
            self.session = onnxruntime.InferenceSession(MODEL_PATH, options, providers=["CPUExecutionProvider"])
            self.input = self.session.get_inputs()[0].name

    def score(self, data: bytes) -> float:
        import numpy
        from PIL import Image

        Image.MAX_IMAGE_PIXELS = MAX_PIXELS
        with Image.open(io.BytesIO(data)) as image:
            image.seek(0)
            pixels = image.convert("RGB").resize((IMAGE_SIZE, IMAGE_SIZE), Image.BILINEAR)
        array = (numpy.asarray(pixels, dtype=numpy.float32) / 255.0 - 0.5) / 0.5
        batch = array.transpose(2, 0, 1)[numpy.newaxis, ...]
        logits = self.session.run(None, {self.input: batch})[0][0]
        exp = numpy.exp(logits - logits.max())
        return float((exp / exp.sum())[1])

    def scan(self, data: bytes, mime: str) -> list:
        if self.session is None or not mime.startswith("image/") or mime == "image/svg+xml":
            return []
        try:
            score = self.score(data)
        except Exception as error:  # broken or huge image: say so, don't fail the whole scan
            return [Finding("content.unreadable-image", "image", "info", "Image couldn't be checked", str(error)[:200])]
        if score < NSFW_THRESHOLD:
            return []
        return [Finding("content.nsfw", "image", RISKY, "Adult image", f"Adult content score {score:.2f} out of 1.")]
