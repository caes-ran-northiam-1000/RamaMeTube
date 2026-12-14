import { VideoCard, type CardData } from "./VideoCard";

export function VideoGrid({
  items,
  selectable = false,
  selectedIds,
  onToggleSelect,
}: {
  items: CardData[];
  selectable?: boolean;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
}) {
  return (
    <ul className="video-grid">
      {items.map((item) => (
        <VideoCard
          key={item.id}
          video={item}
          selectable={selectable}
          selected={selectedIds?.has(item.id) ?? false}
          onToggleSelect={onToggleSelect}
        />
      ))}
    </ul>
  );
}
