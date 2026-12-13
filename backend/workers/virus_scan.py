import os
import socket
import struct
from typing import NamedTuple

CLAMAV_HOST = os.environ.get("CLAMAV_HOST", "clamav")
CLAMAV_PORT = int(os.environ.get("CLAMAV_PORT", "3310"))
_CHUNK = 1024 * 1024


class ScanResult(NamedTuple):
    clean: bool
    signature: str | None


def scan_file(path) -> ScanResult:
    with socket.create_connection((CLAMAV_HOST, CLAMAV_PORT), timeout=600) as sock:
        sock.sendall(b"zINSTREAM\0")
        with open(path, "rb") as handle:
            while chunk := handle.read(_CHUNK):
                sock.sendall(struct.pack("!I", len(chunk)) + chunk)
        sock.sendall(struct.pack("!I", 0))

        reply = b""
        while True:
            part = sock.recv(4096)
            if not part:
                break
            reply += part

    text = reply.decode(errors="replace").strip("\x00\n\r ")
    # Replies look like "stream: OK" or "stream: Eicar-Test-Signature FOUND".
    if text.endswith("OK"):
        return ScanResult(clean=True, signature=None)
    if text.endswith("FOUND"):
        signature = text.split(":", 1)[1].rsplit("FOUND", 1)[0].strip()
        return ScanResult(clean=False, signature=signature)
    raise RuntimeError(f"ClamAV returned an unexpected reply: {text!r}")
