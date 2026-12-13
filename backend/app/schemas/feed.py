from pydantic import BaseModel


class FeedItemOut(BaseModel):
    video_id: str
    title: str
    duration_seconds: float | None = None
    is_favorite: bool
    watch_percent: float | None = None      # None = never started
    thumb_url: str
    thumb_path: str                          # bearer-auth fallback endpoint


class FeedPageOut(BaseModel):
    items: list[FeedItemOut]
    seed: int | None = None                  # only for shuffle; send it back for the next page
    page: int
    has_more: bool
