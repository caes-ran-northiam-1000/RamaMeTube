import { useCallback, useEffect, useRef, useState } from "react";
import { feedApi, type FeedMode } from "../api/feed";
import type { FeedItem } from "../types";

interface FeedCursor {
  generation: number;
  seed: number | null;
  page: number;
  hasMore: boolean;
  busy: boolean;
}

const fresh = (generation: number): FeedCursor => ({
  generation,
  seed: null,
  page: 0,
  hasMore: true,
  busy: false,
});

export function useInfiniteFeed(mode: FeedMode) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cursor = useRef<FeedCursor>(fresh(0));

  const load = useCallback(
    async (reset: boolean) => {
      const c = cursor.current;
      if (c.busy || (!reset && !c.hasMore)) return;
      c.busy = true;
      const generation = c.generation;
      setLoading(true);
      setError(null);

      try {
        const page = reset ? 1 : c.page + 1;
        // Reset forgets the seed, so the server picks a new one.
        const seed = reset ? undefined : c.seed ?? undefined;
        const res = await feedApi.page({ mode, seed, page });
        if (cursor.current.generation !== generation) return; // mode changed while loading

        c.page = res.page;
        c.hasMore = res.has_more;
        if (res.seed !== null) c.seed = res.seed;
        setItems((prev) => (reset ? res.items : [...prev, ...res.items]));
        setHasMore(res.has_more);
      } catch {
        if (cursor.current.generation === generation) {
          setError("Could not load more videos.");
        }
      } finally {
        if (cursor.current.generation === generation) {
          c.busy = false;
          setLoading(false);
        }
      }
    },
    [mode],
  );

  useEffect(() => {
    cursor.current = fresh(cursor.current.generation + 1);
    setItems([]);
    setHasMore(true);
    void load(true);
  }, [mode, load]);

  return {
    items,
    hasMore,
    loading,
    error,
    loadMore: () => load(false),
    reshuffle: () => load(true),
  };
}
