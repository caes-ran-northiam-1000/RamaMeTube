import { NavLink } from "react-router-dom";

const PRIMARY = [
  { to: "/", label: "Home", end: true },
  { to: "/library", label: "Library" },
  { to: "/upload", label: "Upload" },
  { to: "/search", label: "Search" },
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
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
