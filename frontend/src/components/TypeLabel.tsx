import { formatType } from "../lib/format";
import { typeColor } from "../lib/typeColors";
import type { IndicatorType } from "../types";

/** Indicator type with the same colour it has in the graphs. */
export function TypeLabel({ type, className }: { type: IndicatorType; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-xs text-muted ${className ?? ""}`}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: typeColor(type) }} />
      {formatType(type)}
    </span>
  );
}
