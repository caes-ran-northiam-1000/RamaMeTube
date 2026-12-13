import { Link } from "react-router-dom";

interface Props {
  title: string;
  body?: string;
  action?: { label: string; to: string };
}

export function EmptyState({ title, body, action }: Props) {
  return (
    <section className="empty-state">
      <h2>{title}</h2>
      {body && <p className="muted">{body}</p>}
      {action && <Link className="button" to={action.to}>{action.label}</Link>}
    </section>
  );
}
