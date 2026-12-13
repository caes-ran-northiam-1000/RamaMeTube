interface Props {
  current: string;
  onSelect: (folder: string) => void;
}

export function FolderNav({ current, onSelect }: Props) {
  const parts = current ? current.split("/").filter(Boolean) : [];

  return (
    <nav aria-label="Folder" className="breadcrumb">
      <button type="button" onClick={() => onSelect("")} aria-current={parts.length === 0 ? "page" : undefined}>
        All videos
      </button>
      {parts.map((part, i) => {
        const path = parts.slice(0, i + 1).join("/");
        const last = i === parts.length - 1;
        return (
          <span key={path}>
            <span aria-hidden="true"> / </span>
            <button type="button" onClick={() => onSelect(path)} aria-current={last ? "page" : undefined}>
              {part}
            </button>
          </span>
        );
      })}
    </nav>
  );
}
