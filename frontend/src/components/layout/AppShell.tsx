import { Outlet, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { authApi } from "../../api/auth";
import { videosApi } from "../../api/videos";
import { useAuthStore } from "../../store/authStore";
import { useOfflineStatus } from "../../hooks/useOfflineStatus";
import { useOfflineStore } from "../../lib/offlineStore";
import { safeStorage } from "../../lib/safeStorage";
import { clearUploadSession } from "../../hooks/useChunkedUpload";
import { TopBar } from "./TopBar";
import { Sidebar } from "./Sidebar";
import { BottomNav } from "./BottomNav";
import { Toaster } from "../common/Toast";
import { CommandPalette } from "./CommandPalette";

const SIDEBAR_KEY = "rmt-sidebar";

export function AppShell() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const clear = useAuthStore((state) => state.clear);
  const offline = useOfflineStatus();
  const flush = useOfflineStore((state) => state.flush);
  const pending = useOfflineStore((state) => Object.keys(state.queue).length);
  const [collapsed, setCollapsed] = useState(() => safeStorage.getItem(SIDEBAR_KEY) === "collapsed");
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    safeStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "open");
  }, [collapsed]);

  useEffect(() => {
    if (offline) return;
    if (pending > 0) void flush();
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [offline, pending, flush]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const isTyping = target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      } else if (event.key === "/" && !isTyping && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setCommandOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function signOut() {
    void authApi.logout().catch(() => {});
    clearUploadSession();
    videosApi.clearThumbCache();
    clear();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <TopBar
        onToggleSidebar={() => setCollapsed((value) => !value)}
        onOpenCommand={() => setCommandOpen(true)}
        userLabel={user?.display_name || user?.email || ""}
        onSignOut={signOut}
      />
      {offline && <div className="banner" role="status">You're offline. {pending > 0 ? pending + " playback update(s) are safely queued on this device." : "Changes will sync when you reconnect."}</div>}
      {!offline && pending > 0 && (
        <div className="sync-banner" role="status">
          <span>{pending} playback update(s) waiting to sync from this device.</span>
          <button type="button" onClick={() => void flush()}>Sync now</button>
        </div>
      )}
      <div className="shell-body">
        <Sidebar collapsed={collapsed} />
        <div id="main" className="app-main" tabIndex={-1}>
          <Outlet />
        </div>
      </div>
      <BottomNav />
      <Toaster />
      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
