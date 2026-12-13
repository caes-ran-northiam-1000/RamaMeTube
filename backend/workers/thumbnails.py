import subprocess
from pathlib import Path

_FFMPEG = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]


def make_thumbnail(src: Path, out_dir: Path, duration: float) -> Path:
    """A 640px-wide still at 10% of the runtime."""
    at = max(0.0, duration * 0.1)
    out = out_dir / "thumb.jpg"
    subprocess.run(
        [*_FFMPEG, "-ss", f"{at:.3f}", "-i", str(src),
         "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", str(out)],
        check=True, timeout=600,
    )
    return out


def make_preview(src: Path, out_dir: Path, duration: float, seconds: int = 6) -> Path:
    """A short muted WebM clip used for hover previews."""
    start = max(0.0, duration * 0.25)
    out = out_dir / "preview.webm"
    subprocess.run(
        [*_FFMPEG, "-ss", f"{start:.3f}", "-i", str(src), "-t", str(seconds),
         "-vf", "scale=320:-2", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "45",
         "-an", str(out)],
        check=True, timeout=600,
    )
    return out
