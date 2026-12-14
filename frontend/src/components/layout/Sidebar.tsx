import { NavLink } from "react-router-dom";
import { Icon, type IconName } from "./icons";

const ITEMS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/library", label: "Library", icon: "library" },
  { to: "/collections", label: "Collections", icon: "collections" },
  { to: "/journal", label: "Journal", icon: "journal" },
  { to: "/upload", label: "Upload", icon: "upload" },
  { to: "/search", label: "Search", icon: "search" },
  { to: "/trash", label: "Trash", icon: "trash" },
  { to: "/settings", label: "Settings", icon: "settings" },
];

interface Props {
  collapsed: boolean;
}

/** Desktop guide. Collapses to icons only. Hidden on phones, where BottomNav takes over. */
export function Sidebar({ collapsed }: Props) {
  return (
    <nav aria-label="Main" className={collapsed ? "sidebar collapsed" : "sidebar"}>
      <ul>
        {ITEMS.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              title={item.label}
              className={({ isActive }) => (isActive ? "side-link active" : "side-link")}
            >
              <Icon name={item.icon} />
              <span className="side-label">{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
