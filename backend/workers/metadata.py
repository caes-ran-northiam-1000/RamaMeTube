import json
import re
import subprocess
from datetime import datetime
from fractions import Fraction

from app.core.errors import UnprocessableMedia

# ISO 6709 location tag, e.g. "+27.5916+086.5640/" or "+27.5916+086.5640+8848.000/".
_LOCATION = re.compile(r"([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)")


def _fraction(value: str | None) -> float | None:
    if not value:
        return None
    try:
        frac = Fraction(value)
    except (ValueError, ZeroDivisionError):
        return None
    return float(frac) if frac > 0 else None


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _parse_location(value: str | None) -> tuple[float | None, float | None]:
    if not value:
        return None, None
    match = _LOCATION.search(value)
    if not match:
        return None, None
    return float(match.group(1)), float(match.group(2))


def probe(path) -> dict:
    """Read container and stream facts with ffprobe. Raises UnprocessableMedia if the file is not usable."""
    cmd = [
        "ffprobe", "-v", "error",
        "-print_format", "json",
        "-show_format", "-show_streams",
        str(path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if proc.returncode != 0:
        raise UnprocessableMedia("This file could not be read as a video")

    data = json.loads(proc.stdout or "{}")
    streams = data.get("streams", [])
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    if video is None:
        raise UnprocessableMedia("This file has no video track")
    has_audio = any(s.get("codec_type") == "audio" for s in streams)

    fmt = data.get("format", {})
    tags = {**fmt.get("tags", {}), **video.get("tags", {})}
    lat, lon = _parse_location(tags.get("location") or tags.get("location-eng"))

    duration = fmt.get("duration") or video.get("duration") or 0
    return {
        "duration_seconds": round(float(duration), 3),
        "width": video.get("width"),
        "height": video.get("height"),
        "codec": video.get("codec_name"),
        "fps": round(_fraction(video.get("avg_frame_rate") or video.get("r_frame_rate")) or 0, 3) or None,
        "recorded_at": _parse_time(tags.get("creation_time")),
        "latitude": lat,
        "longitude": lon,
        "has_audio": has_audio,
    }
