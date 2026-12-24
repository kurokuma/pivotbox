interface TagChipProps {
  name: string;
  onClick?: () => void;
}

const BASE = "inline-flex items-center rounded bg-raised px-2 py-0.5 text-xs text-muted";

export function TagChip({ name, onClick }: TagChipProps) {
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${BASE} hover:bg-line hover:text-accent`}>
        {name}
      </button>
    );
  }

  return <span className={BASE}>{name}</span>;
}
