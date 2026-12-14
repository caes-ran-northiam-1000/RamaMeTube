import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { videosApi } from "../../api/videos";
import { UpNextPanel } from "../../components/player/UpNextPanel";

vi.mock("../../api/videos", () => ({
  videosApi: {
    retainThumbObjectUrl: vi.fn(() => Promise.resolve("blob:thumbnail")),
    releaseThumbObjectUrl: vi.fn(),
  },
}));

describe("UpNextPanel", () => {
  it("shows signed thumbnail URLs and links to the recommendation watch page", async () => {

    render(
      <MemoryRouter>
        <UpNextPanel
          items={[{
            id: "v_next",
            title: "Next video",
            duration_seconds: 45,
            is_favorite: true,
            thumb_url: "https://media.example.test/thumb.jpg?signature=test",
          }]}
        />
      </MemoryRouter>,
    );

    const link = screen.getByRole("link", { name: /Next video.*Favorite/ });
    expect(link).toHaveAttribute("href", "/videos/v_next");
    expect(screen.getByText("0:45")).toBeInTheDocument();
    expect(link.querySelector("img")).toHaveAttribute("src", "https://media.example.test/thumb.jpg?signature=test");
    expect(videosApi.retainThumbObjectUrl).not.toHaveBeenCalled();
  });

  it("loads and releases a private thumbnail when no signed URL is supplied", async () => {
    const view = render(
      <MemoryRouter>
        <UpNextPanel
          items={[{
            id: "v_private",
            title: "Private video",
            duration_seconds: null,
            is_favorite: false,
          }]}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Private video/ }).querySelector("img"))
        .toHaveAttribute("src", "blob:thumbnail");
    });
    expect(videosApi.retainThumbObjectUrl).toHaveBeenCalledWith("v_private");

    view.unmount();
    expect(videosApi.releaseThumbObjectUrl).toHaveBeenCalledWith("v_private");
  });
});
