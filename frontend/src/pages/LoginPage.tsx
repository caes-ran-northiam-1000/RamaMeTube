import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { isTwoFactorChallenge } from "../types";
import { useAuthStore } from "../store/authStore";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((s) => s.setSession);
  const setUser = useAuthStore((s) => s.setUser);
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (challenge) {
        const tokens = await authApi.loginTwoFactor(challenge, code.trim());
        setSession(tokens, keepSignedIn);
        setUser(await authApi.me());
      } else {
        const result = await authApi.login(email.trim(), password, keepSignedIn);
        if (isTwoFactorChallenge(result)) {
          setChallenge(result.challenge_token);
          setCode("");
          return;
        }
        setSession(result, keepSignedIn);
        setUser(await authApi.me());
      }
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onDevLogin() {
    setBusy(true);
    setError(null);
    try {
      const tokens = await authApi.devLogin();
      setSession(tokens, true);
      setUser(await authApi.me());
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Development sign-in failed. Try regular sign-in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <h1>{challenge ? "Two-factor code" : "Sign in"}</h1>
      <form onSubmit={onSubmit} className="stack">
        {!challenge ? (
          <>
            <label>
              Email
              <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label>
              Password
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label className="row">
              <input type="checkbox" checked={keepSignedIn} onChange={(e) => setKeepSignedIn(e.target.checked)} />
              Keep me signed in on this device
            </label>
          </>
        ) : (
          <label>
            Code from your authenticator app or a recovery code
            <input inputMode="text" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}

        {error && <p role="alert" className="error">{error}</p>}

        <div className="row">
          {!challenge && import.meta.env.DEV && (
            <button type="button" disabled={busy} onClick={onDevLogin}>Dev</button>
          )}
          <button type="submit" disabled={busy}>{busy ? "Signing in…" : challenge ? "Verify" : "Sign in"}</button>
        </div>
      </form>

      {!challenge && <p>No account? <Link to="/register">Create one</Link></p>}
    </main>
  );
}
