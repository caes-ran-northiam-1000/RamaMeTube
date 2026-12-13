import { useCallback, useEffect, useState, type FormEvent } from "react";
import { sharingApi, type ShareLink } from "../../api/sharing";
import { ApiError } from "../../api/client";
import { formatDate } from "../../lib/formatDate";
import { ConfirmDialog } from "../common/ConfirmDialog";

interface Props {
  videoId: string;
  onClose: () => void;
}

export function ShareDialog({ videoId, onClose }: Props) {
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [expiresDays, setExpiresDays] = useState<number | "">(7);
  const [password, setPassword] = useState("");
  const [allowDownload, setAllowDownload] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLinks((await sharingApi.list(videoId)).items);
    } catch {
      setError("Could not load share links.");
    }
  }, [videoId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await sharingApi.create(videoId, {
        expires_in_days: expiresDays === "" ? null : expiresDays,
        password: password || null,
        allow_download: allowDownload,
        include_notes: includeNotes,
      });
      // The raw token is returned only once, here. It is never shown again.
      setNewUrl(res.url);
      setPassword("");
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the link.");
    }
  }

  async function onRevoke() {
    if (!revokeId) return;
    const id = revokeId;
    setRevokeId(null);
    try {
      await sharingApi.revoke(id);
      await refresh();
    } catch {
      setError("Could not revoke that link.");
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setError("Copy failed. Select the link and copy it yourself.");
    }
  }

  return (
    <>
      <ConfirmDialog title="Share video" body="Anyone with the link can watch while it's active." onConfirm={onClose} onCancel={onClose} confirmLabel="Done">
        <div className="stack">
          <form onSubmit={onCreate} className="stack card">
            <label>
              Expires after (days, blank for never)
              <input type="number" min={1} value={expiresDays} onChange={(e) => setExpiresDays(e.target.value === "" ? "" : Number(e.target.value))} />
            </label>
            <label>
              Password (optional)
              <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label className="row">
              <input type="checkbox" checked={allowDownload} onChange={(e) => setAllowDownload(e.target.checked)} />
              Allow download
            </label>
            <label className="row">
              <input type="checkbox" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} />
              Include my notes
            </label>
            <button type="submit">Create link</button>
          </form>

          {newUrl && (
            <div className="card stack" role="status">
              <p>New link. Copy it now: it won't be shown again.</p>
              <input readOnly value={newUrl} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" onClick={() => copy(newUrl)}>Copy link</button>
            </div>
          )}

          {error && <p role="alert" className="error">{error}</p>}

          <ul className="list">
            {links.map((l) => (
              <li key={l.id} className="row-between">
                <span>
                  {l.revoked ? "Revoked" : l.expires_at ? `Expires ${formatDate(l.expires_at)}` : "No expiry"}
                  {l.requires_password && " · password"}
                  <span className="muted"> · {l.access_count} views</span>
                </span>
                {!l.revoked && <button type="button" onClick={() => setRevokeId(l.id)}>Revoke</button>}
              </li>
            ))}
          </ul>
        </div>
      </ConfirmDialog>

      {revokeId && (
        <ConfirmDialog
          title="Revoke this link?"
          body="People using it will lose access straight away."
          confirmLabel="Revoke"
          onConfirm={onRevoke}
          onCancel={() => setRevokeId(null)}
        />
      )}
    </>
  );
}
