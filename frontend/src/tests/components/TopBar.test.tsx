import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { TopBar } from "../../components/layout/TopBar";

function CurrentPath() {
  const location = useLocation();
  return <p data-testid="path">{location.pathname + location.search}</p>;
}

function renderBar(onSignOut = vi.fn()) {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <TopBar onToggleSidebar={() => {}} userLabel="Demo" onSignOut={onSignOut} />
      <Routes>
        <Route path="*" element={<CurrentPath />} />
      </Routes>
    </MemoryRouter>,
  );
  return { onSignOut };
}

describe("TopBar", () => {
  it("sends the top search to the search page", () => {
    renderBar();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  family trip " } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByTestId("path")).toHaveTextContent("/search?q=family%20trip");
  });

  it("keeps Settings and Trash in the account menu, not the bar", () => {
    renderBar();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Account menu for Demo" }));
    expect(screen.getByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Trash" })).toBeInTheDocument();
  });

  it("closes the account menu on Escape", () => {
    renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Account menu for Demo" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("signs out from the account menu", () => {
    const { onSignOut } = renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Account menu for Demo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });
});
