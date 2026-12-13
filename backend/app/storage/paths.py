"""Object-storage key layout (design doc section 6).

  users/<user_pub>/videos/<video_pub>/original.<ext>
  users/<user_pub>/videos/<video_pub>/<rendition>/index.m3u8
  users/<user_pub>/videos/<video_pub>/<rendition>/seg_000.ts
  users/<user_pub>/videos/<video_pub>/thumb.jpg
  users/<user_pub>/videos/<video_pub>/preview.webm
  users/<user_pub>/canvas/photocards/<artefact_id>.<ext>
  users/<user_pub>/exports/<job_id>.zip

Prefixes end in "/" so that deleting one never matches a neighbouring id.
"""


def user_prefix(user_pub: str) -> str:
    return f"users/{user_pub}/"


def video_prefix(user_pub: str, video_pub: str) -> str:
    return f"users/{user_pub}/videos/{video_pub}/"


def original_key(user_pub: str, video_pub: str, ext: str) -> str:
    return f"{video_prefix(user_pub, video_pub)}original.{ext}"


def rendition_dir(user_pub: str, video_pub: str, name: str) -> str:
    return f"{video_prefix(user_pub, video_pub)}{name}/"


def rendition_playlist_key(user_pub: str, video_pub: str, name: str) -> str:
    return f"{rendition_dir(user_pub, video_pub, name)}index.m3u8"


def segment_key(user_pub: str, video_pub: str, name: str, index: int) -> str:
    return f"{rendition_dir(user_pub, video_pub, name)}seg_{index:03d}.ts"


def thumb_key(user_pub: str, video_pub: str) -> str:
    return f"{video_prefix(user_pub, video_pub)}thumb.jpg"


def preview_key(user_pub: str, video_pub: str) -> str:
    return f"{video_prefix(user_pub, video_pub)}preview.webm"


def canvas_image_key(user_pub: str, artefact_id: str, ext: str) -> str:
    return f"users/{user_pub}/canvas/photocards/{artefact_id}.{ext}"


def export_key(user_pub: str, job_id: str) -> str:
    return f"users/{user_pub}/exports/{job_id}.zip"
