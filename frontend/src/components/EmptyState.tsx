interface EmptyStateProps {
  title: string;
  description: string;
}

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div className="rounded-lg bg-panel px-4 py-8 text-center">
      <p className="text-sm font-semibold text-text">{title}</p>
      <p className="mt-1 text-xs text-muted">{description}</p>
    </div>
  );
}
