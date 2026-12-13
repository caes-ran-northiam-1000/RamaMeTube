import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "./icons";
import { ThemeToggle } from "./ThemeToggle";
import { AccountMenu } from "./AccountMenu";

interface Props {
  onToggleSidebar: () => void;
  userLabel: string;
  onSignOut: () => void;
}

export function TopBar({ onToggleSidebar, userLabel, onSignOut }: Props) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState("");

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const q = draft.trim();
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
  }

  return (
    <header className="topbar">
      <div className="topbar-start">
        <button type="button" className="icon-btn sidebar-toggle" aria-label="Toggle sidebar" onClick={onToggleSidebar}>
          <Icon name="menu" />
        </button>
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">▶</span>
          RamaMETube
        </Link>
      </div>

      <form className="topbar-search" role="search" onSubmit={onSearch}>
        <label className="sr-only" htmlFor="top-search">Search your library</label>
        <input id="top-search" type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search your library" />
        <button type="submit" className="search-submit" aria-label="Search">
          <Icon name="search" />
        </button>
      </form>

      <div className="topbar-end">
        <Link to="/upload" className="btn-upload">
          <Icon name="upload" />
          <span>Upload</span>
        </Link>
        <ThemeToggle />
        <AccountMenu userLabel={userLabel} onSignOut={onSignOut} />
      </div>
    </header>
  );
}
