import type { CardData } from "./VideoCard";
import { VideoGrid } from "./VideoGrid";

interface Props {
  items: CardData[];
}

const MIN_PERCENT = 1;
const MAX_PERCENT = 94;

export function ContinueWatching({ items }: Props) {
  const inProgress = items.filter(
    (v) => (v.watch_percent ?? 0) >= MIN_PERCENT && (v.watch_percent ?? 0) <= MAX_PERCENT,
  );
  if (inProgress.length === 0) return null;

  return (
    <section aria-labelledby="continue-h" className="continue-watching">
      <h2 id="continue-h">Continue watching</h2>
      <VideoGrid items={inProgress} />
    </section>
  );
}
