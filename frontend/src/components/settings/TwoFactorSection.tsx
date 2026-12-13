import { useState, type FormEvent } from "react";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import { useAuthStore } from "../../store/authStore";

interface Setup { secret: string; provisioningUri: string; }

export function TwoFactorSection({ onChanged }: { onChanged: () => void }) {
  const user = useAuthStore((s) => s.user);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const enabled = !!user?.two_factor_enabled;

  async function start() {
    setError(null);
    try {
      const res = await authApi.twoFactorSetup();
      setSetup({ secret: res.secret, provisioningUri: res.otpauth_uri });
      setRecoveryCodes([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not start setup.");
    }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await authApi.twoFactorEnable(code.trim());
      setRecoveryCodes(res.recovery_codes);
      setSetup(null);
      setCode("");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That code didn't match.");
    }
  }

  async function disable(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await authApi.twoFactorDisable(code.trim());
      setCode("");
      setRecoveryCodes([]);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not turn off two-factor sign-in.");
    }
  }

  if (recoveryCodes.length > 0) {
    return <div className="stack">
      <h3>Save your recovery codes</h3>
      <p className="muted">Each code works once. They will not be shown again after you close this panel.</p>
      <ul className="recovery-codes">{recoveryCodes.map((item) => <li key={item}><code>{item}</code></li>)}</ul>
      <button type="button" onClick={() => setRecoveryCodes([])}>I've saved these codes</button>
    </div>;
  }

  if (enabled) {
    return <form onSubmit={disable} className="stack">
      <p>Two-factor sign-in is on.</p>
      <label>Current code<input inputMode="text" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" className="danger">Turn off two-factor sign-in</button>
    </form>;
  }

  if (!setup) {
    return <div className="stack">
      <p className="muted">Add a second step at sign-in, using an authenticator app.</p>
      <button type="button" onClick={start}>Set up two-factor sign-in</button>
      {error && <p role="alert" className="error">{error}</p>}
    </div>;
  }

  return <div className="stack">
    <p>Scan this provisioning URI in your authenticator app, or enter the key manually:</p>
    <code className="secret">{setup.secret}</code>
    <details><summary>Show setup URI</summary><code>{setup.provisioningUri}</code></details>
    <form onSubmit={confirm} className="stack">
      <label>Code from the app<input inputMode="text" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row"><button type="submit">Turn on</button><button type="button" onClick={() => setSetup(null)}>Cancel</button></div>
    </form>
  </div>;
}
