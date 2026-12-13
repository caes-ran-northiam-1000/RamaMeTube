import { useState, type FormEvent } from "react";
import { authApi } from "../../api/auth";
import { ApiError } from "../../api/client";
import { useAuthStore } from "../../store/authStore";
import { useThemeStore } from "../../store/themeStore";
import { useToastStore } from "../../store/toastStore";
import { ThemePicker } from "./ThemePicker";
import { TwoFactorSection } from "./TwoFactorSection";
import { Button } from "../common/Button";

interface Props { onChanged: () => void; }

export function AccountSection({ onChanged }: Props) {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const preference = useThemeStore((s) => s.preference);
  const setPreference = useThemeStore((s) => s.setPreference);
  const toast = useToastStore((s) => s.push);
  const [name, setName] = useState(user?.display_name ?? "");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);

  async function refreshUser() {
    setUser(await authApi.me());
    onChanged();
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await authApi.updateProfile({ display_name: name.trim() });
      setUser(updated);
      toast("Profile saved", "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not save your profile.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await authApi.changePassword(current, next);
      setCurrent("");
      setNext("");
      toast("Password changed. Other devices were signed out.", "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not change your password.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card stack" aria-labelledby="account-h">
      <h2 id="account-h">Account</h2>
      <form onSubmit={saveProfile} className="stack">
        <label>Display name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
        <label>Email<input type="email" value={user?.email ?? ""} readOnly aria-readonly="true" /></label>
        <div><Button type="submit" variant="primary" loading={saving}>Save profile</Button></div>
      </form>
      <form onSubmit={changePassword} className="stack">
        <h3>Change password</h3>
        <label>Current password<input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label>New password (at least 12 characters)<input type="password" autoComplete="new-password" minLength={12} required value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <div><Button type="submit" variant="secondary" loading={saving}>Change password</Button></div>
      </form>
      <ThemePicker value={preference} onChange={setPreference} />
      <TwoFactorSection onChanged={() => void refreshUser()} />
    </section>
  );
}
