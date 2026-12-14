import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initTheme } from "./store/themeStore";
import "./styles/themes.css";
import "./styles/globals.css";
import "./styles/desktop.css";
import "./styles/polish.css";
import "./styles/player-polish.css";

initTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// The service worker is only registered in production builds, so it doesn't cache dev assets.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => {
      // Offline support is optional. The app works without it.
    });
  });
}
