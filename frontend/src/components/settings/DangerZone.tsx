import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { settingsApi } from "../../api/settings";
import { ApiError } from "../../api/client";
import { useAuthStore } from "../../store/authStore";
import { Button } from "../common/Button";
import { ConfirmDialog } from "../common/ConfirmDialog";

export function DangerZone() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const clear = useAuthStore((s) => s.clear);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await settingsApi.deleteAccount(password, code.trim() || undefined);
      clear();
      navigate("/login", { replace: true, state: { notice: "Your account is being deleted." } });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete the account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack danger-zone" aria-labelledby="danger-h">
      <h2 id="danger-h">Delete account</h2>
      <p>Permanently deletes your videos, notes, share links and devices. This can't be undone.</p>
      <div>
        <Button variant="danger" onClick={() => setOpen(true)}>Delete account</Button>
      </div>

      {open && (
        <ConfirmDialog
          title="Delete your account?"
          body="Everything you've uploaded is removed. Export first if you want a copy."
          onCancel={() => setOpen(false)}
          onConfirm={() => {}}
        >
          <form onSubmit={submit} className="stack">
            <label>
              Password
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {user?.two_factor_enabled && (
              <label>
                Two-factor code
                <input inputMode="text" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
              </label>
            )}
            {error && <p role="alert" className="error">{error}</p>}
            <Button type="submit" variant="danger" loading={busy}>Delete account</Button>
          </form>
        </ConfirmDialog>
      )}
    </section>
  );
}
