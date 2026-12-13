import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { videosApi } from "../../api/videos";
import { UpNextPanel } from "../../components/player/UpNextPanel";

vi.mock("../../api/videos", () => ({
  videosApi: { thumbObjectUrl: vi.fn() },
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
    expect(videosApi.thumbObjectUrl).not.toHaveBeenCalled();
  });
});
