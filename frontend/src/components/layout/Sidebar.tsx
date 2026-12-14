import { NavLink } from "react-router-dom";
import { Icon, type IconName } from "./icons";

const GROUPS: { title: string; items: { to: string; label: string; icon: IconName; end?: boolean }[] }[] = [
  {
    title: "Workspace",
    items: [
      { to: "/", label: "Home", icon: "home", end: true },
      { to: "/library", label: "Your library", icon: "library" },
      { to: "/collections", label: "Collections", icon: "collections" },
      { to: "/journal", label: "Journal & notes", icon: "journal" },
    ],
  },
  {
    title: "Manage",
    items: [
      { to: "/upload", label: "Upload videos", icon: "upload" },
      { to: "/search", label: "Search", icon: "search" },
      { to: "/trash", label: "Recently deleted", icon: "trash" },
    ],
  },
  {
    title: "Personalise",
    items: [{ to: "/settings", label: "Settings", icon: "settings" }],
  },
];

interface Props { collapsed: boolean; }

export function Sidebar({ collapsed }: Props) {
  return (
    <nav aria-label="Main" className={collapsed ? "sidebar collapsed" : "sidebar"}>
      {GROUPS.map((group) => (
        <section className="sidebar-group" key={group.title}>
          <h2 className="sidebar-heading">{group.title}</h2>
          <ul>
            {group.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  title={item.label}
                  className={({ isActive }) => isActive ? "side-link active" : "side-link"}
                >
                  <Icon name={item.icon} />
                  <span className="side-label">{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="sidebar-note">
        <span className="sidebar-note-mark">R</span>
        <span><strong>Your space.</strong><small>Made for the moments that matter.</small></span>
      </div>
    </nav>
  );
}
