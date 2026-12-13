import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "../../pages/LoginPage";
import { authApi } from "../../api/auth";

vi.mock("../../api/auth", () => ({
  authApi: {
    login: vi.fn(),
    devLogin: vi.fn(),
    loginTwoFactor: vi.fn(),
    me: vi.fn(),
  },
}));

const tokenPair = {
  access_token: "access",
  refresh_token: "refresh",
  expires_in: 900,
  token_type: "Bearer" as const,
};
const user = {
  public_id: "u_demo",
  email: "demo@example.com",
  display_name: "Demo",
  is_admin: false,
  quota_bytes: 1000,
  used_bytes: 0,
  two_factor_enabled: true,
  preferences: {},
  created_at: "2026-01-01T00:00:00Z",
  last_login_at: null,
};

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<p>Signed in</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.mocked(authApi.login).mockReset();
    vi.mocked(authApi.devLogin).mockReset();
    vi.mocked(authApi.loginTwoFactor).mockReset();
    vi.mocked(authApi.me).mockReset();
    vi.mocked(authApi.me).mockResolvedValue(user);
  });

  it("signs in with email and password", async () => {
    vi.mocked(authApi.login).mockResolvedValue(tokenPair);
    renderLogin();

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "demo@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByText("Signed in");
    expect(authApi.login).toHaveBeenCalledWith("demo@example.com", "correct-password", true);
    expect(authApi.me).toHaveBeenCalledOnce();
  });

  it("uses the development sign-in shortcut", async () => {
    vi.mocked(authApi.devLogin).mockResolvedValue(tokenPair);
    renderLogin();

    fireEvent.click(screen.getByRole("button", { name: "Dev" }));

    await screen.findByText("Signed in");
    expect(authApi.devLogin).toHaveBeenCalledOnce();
    expect(authApi.me).toHaveBeenCalledOnce();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it("switches to the two-factor step and verifies the challenge", async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      two_factor_required: true,
      challenge_token: "challenge",
      expires_in: 300,
    });
    vi.mocked(authApi.loginTwoFactor).mockResolvedValue(tokenPair);
    renderLogin();

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "demo@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("heading", { name: "Two-factor code" });
    fireEvent.change(screen.getByLabelText("Code from your authenticator app or a recovery code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    await waitFor(() => expect(authApi.loginTwoFactor).toHaveBeenCalledWith("challenge", "123456"));
    await screen.findByText("Signed in");
  });
});
