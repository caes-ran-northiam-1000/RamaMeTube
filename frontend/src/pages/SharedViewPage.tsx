import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { sharingApi, type SharedVideo } from "../api/sharing";
import { ApiError } from "../api/client";
import { SharedPlayer } from "../components/sharing/SharedPlayer";
import { Spinner } from "../components/common/Spinner";

type State =
  | { kind: "loading" }
  | { kind: "gone" }
  | { kind: "error"; message: string }
  | { kind: "locked"; video: SharedVideo }
  | { kind: "ready"; video: SharedVideo; masterPath: string; allowDownload: boolean };

const SERVER_ERROR = "Something went wrong. Try again.";

/** A server fault or a lost connection. Anything else means the link itself can't be used. */
function isServerFault(err: unknown): boolean {
  return (err instanceof ApiError && err.status >= 500) || err instanceof TypeError;
}

export default function SharedViewPage() {
  const { token = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [unlockToken, setUnlockToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Keep the page out of search engines and out of caches. A share is a bearer link.
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    return () => {
      robots.remove();
    };
  }, []);

  const openStream = useCallback(async (video: SharedVideo, unlock: string | null) => {
    const info = await sharingApi.streamInfo(token, unlock);
    setState({ kind: "ready", video, masterPath: info.master_url, allowDownload: info.allow_download });
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    (async () => {
      try {
        const video = await sharingApi.view(token);
        if (cancelled) return;
        if (video.requires_password) setState({ kind: "locked", video });
        else await openStream(video, null);
      } catch (err) {
        if (cancelled) return;
        setState(isServerFault(err) ? { kind: "error", message: SERVER_ERROR } : { kind: "gone" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, attempt, openStream]);

  async function onUnlock(e: FormEvent) {
    e.preventDefault();
    if (state.kind !== "locked") return;
    setError(null);
    try {
      const res = await sharingApi.unlock(token, password);
      setUnlockToken(res.unlock_token);
      await openStream(state.video, res.unlock_token);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "That password is wrong." : "Could not unlock this video.");
    }
  }

  if (state.kind === "loading") return <main className="page"><Spinner label="Loading" /></main>;

  if (state.kind === "gone") {
    return (
      <main className="page">
        <h1>This link isn't available</h1>
        <p className="muted">It may have expired, been revoked, or never existed.</p>
      </main>
    );
  }

  if (state.kind === "error") {
    return (
      <main className="page">
        <h1>Couldn't load this video</h1>
        <p role="alert" className="error">{state.message}</p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
      </main>
    );
  }

  if (state.kind === "locked") {
    return (
      <main className="page">
        <h1>{state.video.title}</h1>
        <form onSubmit={onUnlock} className="stack">
          <label>
            Password
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <button type="submit">Unlock</button>
        </form>
      </main>
    );
  }

  return (
    <main className="player-page">
      <h1 className="sr-only">{state.video.title}</h1>
      <SharedPlayer
        title={state.video.title}
        src={sharingApi.playlistUrl(state.masterPath)}
        unlockToken={unlockToken}
        allowDownload={state.allowDownload}
        thumbUrl={state.video.thumb_url}
      />
      {state.video.include_notes && <p className="muted">The owner has shared notes with this video.</p>}
    </main>
  );
}
