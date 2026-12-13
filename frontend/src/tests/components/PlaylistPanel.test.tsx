import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { CollectionDetail } from "../../api/collections";
import { PlaylistPanel } from "../../components/collections/PlaylistPanel";

const collection: CollectionDetail = {
  id: "collection-1",
  name: "Road trip",
  description: "",
  sort_mode: "manual",
  kind: "manual",
  rules: null,
  sort_order: 0,
  updated_at: "2026-01-01T00:00:00Z",
  video_count: 2,
  videos: ["one", "two"].map((id) => ({
    public_id: `v_${id}`,
    title: `Video ${id}`,
    folder_path: "/",
    status: "ready",
    duration_seconds: 45,
    width: 1280,
    height: 720,
    size_bytes: 100,
    is_favorite: false,
    watch_later: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  })),
};

describe("PlaylistPanel", () => {
  it("shows the current position, playlist links, and playback toggles", () => {
    const onShuffleChange = vi.fn();
    render(
      <MemoryRouter>
        <PlaylistPanel
          collection={collection}
          videoId="v_two"
          autoplay={false}
          shuffle={false}
          loop={false}
          onAutoplayChange={vi.fn()}
          onShuffleChange={onShuffleChange}
          onLoopChange={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Video one/ })).toHaveAttribute(
      "href",
      "/videos/v_one?list=collection-1&autoplay=1",
    );
    fireEvent.click(screen.getByLabelText("Shuffle"));
    expect(onShuffleChange).toHaveBeenCalledWith(true);
  });
});
