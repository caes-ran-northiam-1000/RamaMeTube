import type { FeedItem } from "../../types";
import { VideoGrid } from "./VideoGrid";

export function FeedGrid({ items }: { items: FeedItem[] }) {
  return (
    <VideoGrid
      items={items.map((item) => ({
        id: item.video_id,
        thumb_url: item.thumb_url,
        title: item.title,
        duration_seconds: item.duration_seconds,
        watch_percent: item.watch_percent,
        is_favorite: item.is_favorite,
      }))}
    />
  );
}
