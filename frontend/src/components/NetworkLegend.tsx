import { TAG_NODE_COLOR, type NetworkNode } from "./NetworkCanvas";
import { formatType } from "../lib/format";
import { typeColor } from "../lib/typeColors";
import type { IndicatorType } from "../types";

interface NetworkLegendProps {
  nodes: NetworkNode[];
  hollowLabel: string;
}

/** Explains only the marks that are actually on the canvas. */
export function NetworkLegend({ nodes, hollowLabel }: NetworkLegendProps) {
  const kinds = [...new Set(nodes.map((node) => node.kind))].filter((kind) => kind !== "tag").sort();

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
      {kinds.map((kind) => (
        <span key={kind} className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: typeColor(kind) }} />
          {formatType(kind as IndicatorType)}
        </span>
      ))}
      {nodes.some((node) => node.kind === "tag") ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rotate-45" style={{ backgroundColor: TAG_NODE_COLOR }} />
          Shared tag
        </span>
      ) : null}
      {nodes.some((node) => node.hollow) ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full border border-muted" />
          {hollowLabel}
        </span>
      ) : null}
    </div>
  );
}
