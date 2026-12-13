import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NoteEditor } from "../../components/canvas/NoteEditor";

describe("NoteEditor", () => {
  it("keeps Save disabled until there is text, then saves trimmed input at the timestamp", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<NoteEditor kind="note" timestamp={42} onSave={onSave} />);

    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText("Write a note"), { target: { value: "  hello  " } });
    expect(save).toBeEnabled();

    fireEvent.click(save);
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ kind: "note", title: undefined, body: "hello", timestamp_seconds: 42 }),
    );
  });
});
