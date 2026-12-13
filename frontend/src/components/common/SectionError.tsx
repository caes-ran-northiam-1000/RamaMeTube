interface Props {
  message: string;
  onRetry?: () => void;
}

export function SectionError({ message, onRetry }: Props) {
  return (
    <div className="section-error" role="alert">
      <p>{message}</p>
      {onRetry && <button type="button" onClick={onRetry}>Try again</button>}
    </div>
  );
}
