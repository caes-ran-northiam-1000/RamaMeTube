import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";

function Harness({ onPlay }: { onPlay: () => void }) {
  useKeyboardShortcuts({ k: onPlay });
  return (
    <>
      <input aria-label="search" />
      <textarea aria-label="notes" />
      <div contentEditable suppressContentEditableWarning data-testid="editable">Write here</div>
      <button type="button">Player</button>
    </>
  );
}

describe("useKeyboardShortcuts", () => {
  it("handles shortcuts outside text-entry targets", () => {
    const onPlay = vi.fn();
    const view = render(<Harness onPlay={onPlay} />);
    act(() => fireEvent.keyDown(view.getByRole("button"), { key: "k" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it("ignores typing targets and modifier shortcuts", () => {
    const onPlay = vi.fn();
    const view = render(<Harness onPlay={onPlay} />);
    fireEvent.keyDown(view.getByLabelText("search"), { key: "k" });
    fireEvent.keyDown(view.getByLabelText("notes"), { key: "k" });
    fireEvent.keyDown(view.getByTestId("editable"), { key: "k" });
    fireEvent.keyDown(view.getByRole("button"), { key: "k", ctrlKey: true });
    fireEvent.keyDown(view.getByRole("button"), { key: "k", metaKey: true });
    fireEvent.keyDown(view.getByRole("button"), { key: "k", altKey: true });
    expect(onPlay).not.toHaveBeenCalled();
  });
});
