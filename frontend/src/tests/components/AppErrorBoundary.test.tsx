import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppErrorBoundary } from "../../components/common/AppErrorBoundary";

function BrokenScreen(): JSX.Element {
  throw new Error("internal component detail");
}

describe("AppErrorBoundary", () => {
  it("shows a safe recovery screen instead of exposing an error stack", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <AppErrorBoundary>
        <BrokenScreen />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload RamaMeTube" })).toBeInTheDocument();
    expect(screen.queryByText("internal component detail")).not.toBeInTheDocument();
    consoleError.mockRestore();
  });
});
