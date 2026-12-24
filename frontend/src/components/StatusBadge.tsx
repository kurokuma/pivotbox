interface StatusBadgeProps {
  label: string;
}

export function StatusBadge({ label }: StatusBadgeProps) {
  return (
    <span className="inline-flex rounded border border-accentSoft bg-accent/10 px-2 py-0.5 font-mono text-xs text-accent">
      {label}
    </span>
  );
}
