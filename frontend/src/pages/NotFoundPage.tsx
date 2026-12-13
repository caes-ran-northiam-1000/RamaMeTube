import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <main className="page">
      <h1>Page not found</h1>
      <p className="muted">That address doesn't go anywhere here.</p>
      <Link to="/">Back to your library</Link>
    </main>
  );
}
