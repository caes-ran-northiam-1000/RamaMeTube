import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useThemeStore, type ThemePreference } from "../../store/themeStore";
import { Icon, type IconName } from "./icons";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface Action {
  id: string;
  label: string;
  description: string;
  icon: IconName;
  keywords: string;
  to?: string;
  theme?: ThemePreference;
}

const ACTIONS: Action[] = [
  { id: "home", label: "Home", description: "Return to your personal video space", icon: "home", keywords: "dashboard start", to: "/" },
  { id: "library", label: "Open library", description: "Browse every video you own", icon: "library", keywords: "videos files browse", to: "/library" },
  { id: "collections", label: "Collections", description: "Organise playlists and smart collections", icon: "collections", keywords: "playlists folders", to: "/collections" },
  { id: "upload", label: "Upload videos", description: "Add videos to your private library", icon: "upload", keywords: "import add media", to: "/upload" },
  { id: "search", label: "Search library", description: "Find titles, notes, journal entries and transcripts", icon: "search", keywords: "find discover", to: "/search" },
  { id: "journal", label: "Journal", description: "Return to your notes and timeline", icon: "journal", keywords: "canvas notes timeline", to: "/journal" },
  { id: "trash", label: "Recently deleted", description: "Restore or permanently remove videos", icon: "trash", keywords: "bin deleted recycle", to: "/trash" },
  { id: "settings", label: "Settings", description: "Manage your account, storage and preferences", icon: "settings", keywords: "profile security preferences", to: "/settings" },
  { id: "theme-system", label: "Use system appearance", description: "Match your device appearance", icon: "settings", keywords: "theme display automatic", theme: "system" },
  { id: "theme-light", label: "Switch to light appearance", description: "Use the bright interface", icon: "settings", keywords: "theme display white", theme: "light" },
  { id: "theme-dark", label: "Switch to dark appearance", description: "Use the dark interface", icon: "settings", keywords: "theme display night", theme: "dark" },
];

export function CommandPalette({ open, onClose }: Props) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const setPreference = useThemeStore((state) => state.setPreference);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return ACTIONS;
    return ACTIONS.filter((action) =>
      (action.label + " " + action.description + " " + action.keywords).toLowerCase().includes(term),
    );
  }, [query]);

  const showSearchFallback = query.trim().length > 0 && filtered.length === 0;
  const optionCount = filtered.length + (showSearchFallback ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setActiveIndex(0);
    inputRef.current?.focus();
    return () => previousFocus?.focus();
  }, [open]);

  useEffect(() => {
    if (activeIndex >= optionCount) setActiveIndex(Math.max(0, optionCount - 1));
  }, [activeIndex, optionCount]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((value) => optionCount ? (value + 1) % optionCount : 0);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((value) => optionCount ? (value - 1 + optionCount) % optionCount : 0);
      } else if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
          'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        );
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (showSearchFallback) {
          navigate("/search?q=" + encodeURIComponent(query.trim()));
          onClose();
        } else {
          const action = filtered[activeIndex];
          if (action) activate(action);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, optionCount, showSearchFallback, query, filtered, activeIndex, navigate, onClose]);

  function activate(action: Action) {
    if (action.theme) setPreference(action.theme);
    else if (action.to) navigate(action.to);
    onClose();
  }

  if (!open) return null;

  return (
    <div className="command-backdrop" onMouseDown={onClose}>
      <section
        ref={dialogRef}
        className="command-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="command-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="command-title" className="sr-only">Quick actions</h2>
        <div className="command-input-wrap">
          <Icon name="search" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
            placeholder="Search pages, actions or your library…"
            aria-label="Search quick actions"
            aria-controls="command-options"
            aria-expanded="true"
            autoComplete="off"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="command-section-label">{query.trim() ? "SUGGESTED ACTIONS" : "QUICK ACCESS"}</div>
        <div id="command-options" className="command-options" role="listbox" aria-label="Quick actions">
          {filtered.map((action, index) => (
            <button
              type="button"
              role="option"
              aria-selected={activeIndex === index}
              className={activeIndex === index ? "command-option active" : "command-option"}
              key={action.id}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => activate(action)}
            >
              <span className="command-option-icon"><Icon name={action.icon} /></span>
              <span className="command-option-copy">
                <strong>{action.label}</strong>
                <small>{action.description}</small>
              </span>
              <span className="command-option-arrow" aria-hidden="true">↵</span>
            </button>
          ))}
          {showSearchFallback && (
            <button
              type="button"
              role="option"
              aria-selected={activeIndex === filtered.length}
              className={activeIndex === filtered.length ? "command-option active" : "command-option"}
              onClick={() => { navigate("/search?q=" + encodeURIComponent(query.trim())); onClose(); }}
            >
              <span className="command-option-icon"><Icon name="search" /></span>
              <span className="command-option-copy">
                <strong>Search for “{query.trim()}”</strong>
                <small>Look across your videos, notes and transcripts</small>
              </span>
              <span className="command-option-arrow" aria-hidden="true">↵</span>
            </button>
          )}
          {filtered.length === 0 && !showSearchFallback && <p className="command-empty">Start typing to find an action.</p>}
        </div>
        <footer className="command-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Select</span>
          <span><kbd>ESC</kbd> Close</span>
        </footer>
      </section>
    </div>
  );
}
