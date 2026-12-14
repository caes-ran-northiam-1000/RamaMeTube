import { NavLink } from "react-router-dom";
import { Icon, type IconName } from "./icons";

const PRIMARY: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/library", label: "Library", icon: "library" },
  { to: "/collections", label: "Collections", icon: "collections" },
  { to: "/upload", label: "Upload", icon: "upload" },
  { to: "/search", label: "Search", icon: "search" },
];

export function BottomNav() {
  return (
    <nav aria-label="Main" className="bottom-nav">
      {PRIMARY.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) => (isActive ? "bottom-link active" : "bottom-link")}
        >
          <Icon name={item.icon} />
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
