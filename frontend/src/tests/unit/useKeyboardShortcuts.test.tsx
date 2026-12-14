import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";

function Harness({ onPlay }: { onPlay: () => void }) {
  useKeyboardShortcuts({ k: onPlay, " ": onPlay });
  return (
    <>
      <input aria-label="search" />
      <textarea aria-label="notes" />
      <div contentEditable suppressContentEditableWarning data-testid="editable">Write here</div>
      <button type="button">Player</button>
      <a href="/library">Library</a>
      <input aria-label="volume" type="range" />
    </>
  );
}

describe("useKeyboardShortcuts", () => {
  it("handles shortcuts when focus is on the page rather than a control", () => {
    const onPlay = vi.fn();
    render(<Harness onPlay={onPlay} />);
    act(() => fireEvent.keyDown(document.body, { key: "k" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it("does not hijack native keyboard behavior on interactive targets", () => {
    const onPlay = vi.fn();
    const view = render(<Harness onPlay={onPlay} />);
    fireEvent.keyDown(view.getByLabelText("search"), { key: "k" });
    fireEvent.keyDown(view.getByLabelText("notes"), { key: "k" });
    fireEvent.keyDown(view.getByTestId("editable"), { key: "k" });
    fireEvent.keyDown(view.getByRole("button", { name: "Player" }), { key: "k" });
    fireEvent.keyDown(view.getByRole("link", { name: "Library" }), { key: "k" });
    fireEvent.keyDown(view.getByLabelText("volume"), { key: " " });
    expect(onPlay).not.toHaveBeenCalled();
  });

  it("ignores modifier shortcuts", () => {
    const onPlay = vi.fn();
    render(<Harness onPlay={onPlay} />);
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "k", metaKey: true });
    fireEvent.keyDown(document.body, { key: "k", altKey: true });
    expect(onPlay).not.toHaveBeenCalled();
  });
});
