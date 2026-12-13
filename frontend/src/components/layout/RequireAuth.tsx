import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { refreshSession } from "../../api/client";
import { COOKIE_REFRESH } from "../../lib/authMode";
import { useAuthStore } from "../../store/authStore";
import { Spinner } from "../common/Spinner";

export function RequireAuth({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const location = useLocation();

  // The access token lives only in memory, so after a reload restore it first.
  // Cookie mode always tries, because the cookie is invisible to JavaScript.
  const canRestore = COOKIE_REFRESH || !!refreshToken;
  const [restoring, setRestoring] = useState(!accessToken && canRestore);

  useEffect(() => {
    if (!restoring) return;
    let cancelled = false;
    refreshSession()
      .catch(() => false)
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [restoring]);

  if (restoring) {
    return <main className="page"><Spinner label="Restoring your session" /></main>;
  }
  if (!accessToken) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}
