import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharingApi } from "../../api/sharing";
import SharedViewPage from "../../pages/SharedViewPage";
import { ApiError } from "../../api/client";

vi.mock("../../api/sharing", () => ({
  sharingApi: {
    view: vi.fn(),
    unlock: vi.fn(),
    streamInfo: vi.fn(),
    playlistUrl: (path: string) => `http://localhost:8000${path}`,
  },
}));
vi.mock("../../components/sharing/SharedPlayer", () => ({
  SharedPlayer: ({ title }: { title: string }) => <div data-testid="shared-player">Playing {title}</div>,
}));

const lockedVideo = {
  title: "Private family video",
  duration_seconds: 30,
  requires_password: true,
  allow_download: false,
  include_notes: false,
  thumb_url: "https://media.example.test/thumb.jpg",
  stream_path: "/s/token/stream",
};

function renderSharePage() {
  return render(
    <MemoryRouter initialEntries={["/s/share-token"]}>
      <Routes>
        <Route path="/s/:token" element={<SharedViewPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("SharedViewPage", () => {
  beforeEach(() => {
    vi.mocked(sharingApi.view).mockReset();
    vi.mocked(sharingApi.unlock).mockReset();
    vi.mocked(sharingApi.streamInfo).mockReset();
    document.head.querySelector('meta[name="robots"]')?.remove();
  });

  it("adds noindex metadata and unlocks a password-protected share", async () => {
    vi.mocked(sharingApi.view).mockResolvedValue(lockedVideo);
    vi.mocked(sharingApi.unlock).mockResolvedValue({ unlock_token: "unlocked", expires_in: 3600 });
    vi.mocked(sharingApi.streamInfo).mockResolvedValue({
      master_url: "/videos/v_demo/hls/master.m3u8?token=abc",
      token_expires_in: 300,
      duration_seconds: 30,
      allow_download: false,
    });
    renderSharePage();

    await screen.findByRole("heading", { name: "Private family video" });
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");

    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    await screen.findByTestId("shared-player");
    expect(sharingApi.unlock).toHaveBeenCalledWith("share-token", "secret");
    expect(sharingApi.streamInfo).toHaveBeenCalledWith("share-token", "unlocked");
  });

  it("shows the same unavailable message for a missing share", async () => {
    vi.mocked(sharingApi.view).mockRejectedValue(new Error("not found"));
    renderSharePage();

    await waitFor(() => expect(screen.getByRole("heading", { name: "This link isn't available" })).toBeInTheDocument());
  });
  it("shows a server error with retry instead of the unavailable message", async () => {
    vi.mocked(sharingApi.view)
      .mockRejectedValueOnce(new ApiError(503, "unavailable", "down"))
      .mockResolvedValueOnce({ ...lockedVideo, requires_password: false });
    vi.mocked(sharingApi.streamInfo).mockResolvedValue({
      master_url: "/videos/v_demo/hls/master.m3u8",
      token_expires_in: 300,
      duration_seconds: 30,
      allow_download: false,
    });
    renderSharePage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
    expect(screen.queryByText("This link isn't available")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByTestId("shared-player");
  });
});
