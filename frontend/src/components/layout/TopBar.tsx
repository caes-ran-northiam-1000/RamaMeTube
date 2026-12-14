import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "./icons";
import { ThemeToggle } from "./ThemeToggle";
import { AccountMenu } from "./AccountMenu";

interface Props {
  onToggleSidebar: () => void;
  onOpenCommand?: () => void;
  userLabel: string;
  onSignOut: () => void;
}

export function TopBar({ onToggleSidebar, onOpenCommand, userLabel, onSignOut }: Props) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState("");

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const query = draft.trim();
    if (query) navigate("/search?q=" + encodeURIComponent(query));
  }

  return (
    <header className="topbar">
      <div className="topbar-start">
        <button type="button" className="icon-btn sidebar-toggle" aria-label="Toggle sidebar" onClick={onToggleSidebar}>
          <Icon name="menu" />
        </button>
        <Link to="/" className="brand" aria-label="RamaMeTube home">
          <span className="brand-mark" aria-hidden="true">R</span>
          <span>Rama<span className="brand-light">MeTube</span></span>
        </Link>
      </div>

      <form className="topbar-search" role="search" onSubmit={onSearch}>
        <label className="sr-only" htmlFor="top-search">Search your library</label>
        <input
          id="top-search"
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Search your videos, notes and transcripts"
        />
        <button type="submit" className="search-submit" aria-label="Search">
          <Icon name="search" />
        </button>
      </form>

      <div className="topbar-end">
        {onOpenCommand && (
        <button type="button" className="command-trigger" onClick={onOpenCommand} aria-label="Open quick actions, Command or Control K">
          <span>Quick actions</span><kbd>⌘ / Ctrl K</kbd>
        </button>
        )}
        <Link to="/upload" className="btn-upload" aria-label="Upload videos">
          <Icon name="upload" />
          <span>Upload</span>
        </Link>
        <ThemeToggle />
        <AccountMenu userLabel={userLabel} onSignOut={onSignOut} />
      </div>
    </header>
  );
}
