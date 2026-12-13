import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { videosApi } from "../../api/videos";
import { TranscriptPanel } from "../../components/player/TranscriptPanel";

vi.mock("../../api/videos", () => ({
  videosApi: { transcript: vi.fn() },
}));

describe("TranscriptPanel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads transcript text and seeks to the selected timestamp", async () => {
    vi.mocked(videosApi.transcript).mockResolvedValue({
      items: [{
        id: 1,
        language: "en",
        start_seconds: 12,
        end_seconds: 14,
        text: "A useful line from the video",
      }],
      total: 1,
    });
    const onJump = vi.fn();

    render(<TranscriptPanel videoId="v_test" onJump={onJump} />);

    const line = await screen.findByRole("button", { name: "0:12 A useful line from the video" });
    fireEvent.click(line);

    expect(onJump).toHaveBeenCalledWith(12);
    await waitFor(() => expect(videosApi.transcript).toHaveBeenCalledWith("v_test", {
      q: undefined,
      limit: 100,
      offset: 0,
    }));
  });
});
