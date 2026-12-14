import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CommandPalette } from "../../components/layout/CommandPalette";

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname + location.search}</output>;
}

function renderPalette(onClose = vi.fn()) {
  return {
    ...render(
      <MemoryRouter initialEntries={["/"]}>
        <CommandPalette open onClose={onClose} />
        <Routes><Route path="*" element={<CurrentPath />} /></Routes>
      </MemoryRouter>,
    ),
    onClose,
  };
}

describe("CommandPalette", () => {
  it("opens a product area using keyboard navigation", () => {
    renderPalette();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyDown(window, { key: "Enter" });

    expect(screen.getByTestId("current-path")).toHaveTextContent("/upload");
  });

  it("turns unmatched text into a library search", () => {
    renderPalette();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search quick actions" }), {
      target: { value: "Northern lights" },
    });
    fireEvent.keyDown(window, { key: "Enter" });

    expect(screen.getByTestId("current-path")).toHaveTextContent("/search?q=Northern%20lights");
  });

  it("closes on Escape", () => {
    const view = renderPalette();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(view.onClose).toHaveBeenCalled();
  });
});
