import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharingApi } from "../../api/sharing";
import { ShareDialog } from "../../components/sharing/ShareDialog";

vi.mock("../../api/sharing", () => ({
  sharingApi: {
    list: vi.fn(),
    create: vi.fn(),
    revoke: vi.fn(),
  },
}));

const api = vi.mocked(sharingApi);

beforeEach(() => {
  vi.resetAllMocks();
  api.list.mockResolvedValue({ items: [] } as never);
});

describe("ShareDialog", () => {
  it("creates a link and shows its URL once", async () => {
    api.create.mockResolvedValue({ url: "https://share.example.test/s/abc" } as never);
    render(<ShareDialog videoId="v1" onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Create link" }));

    expect(await screen.findByDisplayValue("https://share.example.test/s/abc")).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledWith("v1", expect.objectContaining({ expires_in_days: 7, allow_download: false }));
  });

  it("shows an error when creating the link fails", async () => {
    api.create.mockRejectedValue(new Error("boom"));
    render(<ShareDialog videoId="v1" onClose={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Create link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not create the link.");
  });
});
