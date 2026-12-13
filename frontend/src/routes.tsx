import { lazy, Suspense, type ReactNode } from "react";
import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { RequireAuth } from "./components/layout/RequireAuth";
import { Spinner } from "./components/common/Spinner";

const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const HomePage = lazy(() => import("./pages/HomePage"));
const LibraryPage = lazy(() => import("./pages/LibraryPage"));
const CollectionsPage = lazy(() => import("./pages/CollectionsPage"));
const CollectionDetailPage = lazy(() => import("./pages/CollectionDetailPage"));
const PlayerPage = lazy(() => import("./pages/PlayerPage"));
const UploadPage = lazy(() => import("./pages/UploadPage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const JournalTimelinePage = lazy(() => import("./pages/JournalTimelinePage"));
const TrashPage = lazy(() => import("./pages/TrashPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const SharedViewPage = lazy(() => import("./pages/SharedViewPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<main className="page"><Spinner label="Loading page" /></main>}>{children}</Suspense>;
}

function Protected() {
  return (
    <RequireAuth>
      <AppShell />
    </RequireAuth>
  );
}

export const routes: RouteObject[] = [
  { path: "/login", element: <Lazy><LoginPage /></Lazy> },
  { path: "/register", element: <Lazy><RegisterPage /></Lazy> },
  // Public share links: no account, no shell.
  { path: "/s/:token", element: <Lazy><SharedViewPage /></Lazy> },
  {
    element: <Protected />,
    children: [
      { path: "/", element: <Lazy><HomePage /></Lazy> },
      { path: "/library", element: <Lazy><LibraryPage /></Lazy> },
      { path: "/collections", element: <Lazy><CollectionsPage /></Lazy> },
      { path: "/collections/:collectionId", element: <Lazy><CollectionDetailPage /></Lazy> },
      { path: "/videos/:videoId", element: <Lazy><PlayerPage /></Lazy> },
      { path: "/upload", element: <Lazy><UploadPage /></Lazy> },
      { path: "/search", element: <Lazy><SearchPage /></Lazy> },
      { path: "/journal", element: <Lazy><JournalTimelinePage /></Lazy> },
      { path: "/trash", element: <Lazy><TrashPage /></Lazy> },
      { path: "/settings", element: <Lazy><SettingsPage /></Lazy> },
    ],
  },
  { path: "*", element: <Lazy><NotFoundPage /></Lazy> },
];

export const router = createBrowserRouter(routes);

// Kept so existing imports of Outlet from this module keep working.
export { Outlet };

export default function AppRoutes() {
  return <RouterProvider router={router} />;
}
