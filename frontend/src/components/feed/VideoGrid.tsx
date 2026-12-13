import { VideoCard, type CardData } from "./VideoCard";

export function VideoGrid({ items }: { items: CardData[] }) {
  return (
    <ul className="video-grid">
      {items.map((item) => (
        <VideoCard key={item.id} video={item} />
      ))}
    </ul>
  );
}
