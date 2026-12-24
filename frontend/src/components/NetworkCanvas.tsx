import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { LAYOUT_WIDTH, computeForceLayout, layoutSizeFor, type Point } from "../lib/forceLayout";
import { typeColor } from "../lib/typeColors";

export type NetworkTone = "saved" | "embedded" | "tag";

export interface NetworkNode {
  id: string;
  label: string;
  /** Indicator type, or "tag" for a shared-tag hub. Decides the colour. */
  kind: string;
  /** The indicator being viewed. */
  primary?: boolean;
  /** Drawn as an outline to set it apart from the main set. */
  hollow?: boolean;
}

export interface NetworkLink {
  source: string;
  target: string;
  label?: string;
  tone?: NetworkTone;
}

interface NetworkCanvasProps {
  nodes: NetworkNode[];
  links: NetworkLink[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpen?: (id: string) => void;
  /** Node kept at the centre of the layout, e.g. the indicator being viewed. */
  pinnedId?: string;
  height?: number;
}

export const TAG_NODE_COLOR = "#e27d8f";

const LINK_ACTIVE: Record<NetworkTone, string> = {
  saved: "#c3cad6",
  embedded: "#8b93a3",
  tag: TAG_NODE_COLOR,
};

const CANVAS_BG = "#12151c";
const LINK_IDLE = "#4d5666";
const LABEL_IDLE = "#b4bcc9";
const LABEL_SELECTED = "#f2f5fa";

const MIN_SCALE = 0.4;
const MAX_SCALE = 4;
const DRAG_THRESHOLD = 4;
const DOUBLE_CLICK_MS = 400;
// Above this many nodes, labels only show for the selection and its neighbours.
const ALWAYS_LABEL_LIMIT = 22;

export function NetworkCanvas({
  nodes,
  links,
  selectedId,
  onSelect,
  onOpen,
  pinnedId,
  height = 460,
}: NetworkCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const [positions, setPositions] = useState<Record<string, Point>>({});

  const size = useMemo(() => layoutSizeFor(nodes.length), [nodes.length]);
  // The viewBox grows with the graph, so marks must grow with it to keep the
  // same apparent size on screen.
  const unit = size.width / LAYOUT_WIDTH;

  const layout = useMemo(
    () =>
      computeForceLayout(nodes, links, {
        width: size.width,
        height: size.height,
        pinned: pinnedId ? { [pinnedId]: { x: size.width / 2, y: size.height / 2 } } : undefined,
      }),
    [nodes, links, pinnedId, size],
  );

  // Keep any node the user has dragged; adopt computed positions for the rest.
  useEffect(() => {
    setPositions((current) => {
      const next: Record<string, Point> = {};
      for (const node of nodes) {
        next[node.id] = current[node.id] ?? layout[node.id] ?? { x: size.width / 2, y: size.height / 2 };
      }
      return next;
    });
  }, [layout, nodes, size]);

  const nodeDrag = useRef<{ id: string; startX: number; startY: number; moved: boolean } | null>(null);
  const lastClick = useRef<{ id: string; time: number } | null>(null);
  const panDrag = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  const toWorld = useCallback(
    (clientX: number, clientY: number): Point | null => {
      const svg = svgRef.current;
      if (!svg) {
        return null;
      }
      const ctm = svg.getScreenCTM();
      if (!ctm) {
        return null;
      }
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      const inViewBox = point.matrixTransform(ctm.inverse());
      return { x: (inViewBox.x - view.x) / view.scale, y: (inViewBox.y - view.y) / view.scale };
    },
    [view],
  );

  // A plain wheel keeps scrolling the page; Ctrl or Cmd turns it into a zoom.
  // Registered manually because React's onWheel is passive and cannot block
  // the browser's own Ctrl+wheel zoom.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) {
        return;
      }
      event.preventDefault();
      const ctm = svg.getScreenCTM();
      if (!ctm) {
        return;
      }
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const cursor = point.matrixTransform(ctm.inverse());

      setView((current) => {
        const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
        const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
        // Anchor the zoom on the cursor so the graph grows where you point.
        const worldX = (cursor.x - current.x) / current.scale;
        const worldY = (cursor.y - current.y) / current.scale;
        return { scale, x: cursor.x - worldX * scale, y: cursor.y - worldY * scale };
      });
    };

    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, []);

  const neighbours = useMemo(() => {
    const map = new Set<string>();
    if (!selectedId) {
      return map;
    }
    for (const link of links) {
      if (link.source === selectedId) {
        map.add(link.target);
      } else if (link.target === selectedId) {
        map.add(link.source);
      }
    }
    return map;
  }, [links, selectedId]);

  const showAllLabels = nodes.length <= ALWAYS_LABEL_LIMIT;

  const resetView = () => setView({ x: 0, y: 0, scale: 1 });

  if (nodes.length === 0) {
    return (
      <div className="rounded border border-dashed border-line bg-panel px-4 py-10 text-center text-xs text-muted">
        Nothing to plot yet.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-md bg-bg">
      <div className="flex items-center justify-between gap-3 px-3 py-2">
        <p className="text-xs text-muted">
          {nodes.length} nodes / {links.length} links
          <span className="ml-3 text-subtle">drag to move · Ctrl + wheel to zoom · double-click to open</span>
        </p>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs text-subtle">{Math.round(view.scale * 100)}%</span>
          <button type="button" onClick={resetView} className="btn px-2 py-1 text-xs">
            Reset
          </button>
        </div>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${size.width} ${size.height}`}
        style={{ height, backgroundColor: CANVAS_BG }}
        className="w-full touch-none select-none"
        onPointerDown={(event) => {
          // Started on the background: pan the whole graph.
          panDrag.current = {
            startX: event.clientX,
            startY: event.clientY,
            originX: view.x,
            originY: view.y,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (nodeDrag.current) {
            const { startX, startY, moved } = nodeDrag.current;
            if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_THRESHOLD) {
              return;
            }
            const world = toWorld(event.clientX, event.clientY);
            if (!world) {
              return;
            }
            nodeDrag.current.moved = true;
            const id = nodeDrag.current.id;
            setPositions((current) => ({ ...current, [id]: world }));
            return;
          }
          if (panDrag.current) {
            const svg = svgRef.current;
            if (!svg) {
              return;
            }
            // Convert the pixel delta into viewBox units so panning tracks the cursor.
            const ratio = 1 / (svg.getScreenCTM()?.a ?? 1);
            setView((current) => ({
              ...current,
              x: panDrag.current!.originX + (event.clientX - panDrag.current!.startX) * ratio,
              y: panDrag.current!.originY + (event.clientY - panDrag.current!.startY) * ratio,
            }));
          }
        }}
        onPointerUp={(event) => {
          // The SVG holds the pointer capture, so node clicks end here and never
          // reach the node itself.
          const pressed = nodeDrag.current;
          nodeDrag.current = null;
          panDrag.current = null;
          if (pressed && !pressed.moved) {
            const previous = lastClick.current;
            const isDouble = previous?.id === pressed.id && event.timeStamp - previous.time < DOUBLE_CLICK_MS;
            lastClick.current = isDouble ? null : { id: pressed.id, time: event.timeStamp };
            onSelect(pressed.id);
            if (isDouble) {
              onOpen?.(pressed.id);
            }
          }
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => {
          nodeDrag.current = null;
          panDrag.current = null;
        }}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          {links.map((link) => {
            const source = positions[link.source];
            const target = positions[link.target];
            if (!source || !target) {
              return null;
            }
            const active = selectedId !== null && (link.source === selectedId || link.target === selectedId);
            const dimmed = selectedId !== null && !active;
            return (
              <g key={`${link.source}->${link.target}`}>
                <line
                  x1={source.x}
                  y1={source.y}
                  x2={target.x}
                  y2={target.y}
                  stroke={active ? LINK_ACTIVE[link.tone ?? "saved"] : LINK_IDLE}
                  strokeWidth={(active ? 2.2 : 1.4) * unit}
                  strokeDasharray={link.tone === "saved" ? undefined : `${4 * unit} ${4 * unit}`}
                  opacity={dimmed ? 0.5 : 1}
                />
                {active && link.label && link.label !== "manual" ? (
                  <text
                    x={(source.x + target.x) / 2}
                    y={(source.y + target.y) / 2 - 5 * unit}
                    textAnchor="middle"
                    fontSize={11 * unit}
                    fill={LABEL_IDLE}
                    stroke={CANVAS_BG}
                    strokeWidth={4 * unit}
                    paintOrder="stroke"
                  >
                    {link.label}
                  </text>
                ) : null}
              </g>
            );
          })}

          {nodes.map((node) => {
            const point = positions[node.id];
            if (!point) {
              return null;
            }
            const selected = node.id === selectedId;
            const neighbour = neighbours.has(node.id);
            const dimmed = selectedId !== null && !selected && !neighbour;
            const radius = (node.primary ? 12 : selected ? 10 : 7.5) * unit;
            const isTag = node.kind === "tag";
            const color = isTag ? TAG_NODE_COLOR : typeColor(node.kind);
            const shape = {
              fill: node.hollow ? CANVAS_BG : color,
              stroke: selected ? LABEL_SELECTED : node.hollow ? color : CANVAS_BG,
              strokeWidth: (selected ? 3 : 2) * unit,
            };
            const showLabel = showAllLabels || isTag || selected || neighbour;

            return (
              <g
                key={node.id}
                opacity={dimmed ? 0.68 : 1}
                className="cursor-pointer"
                onPointerDown={(event) => {
                  event.stopPropagation();
                  nodeDrag.current = { id: node.id, startX: event.clientX, startY: event.clientY, moved: false };
                  svgRef.current?.setPointerCapture(event.pointerId);
                }}
              >
                {/* Solid fill with a dark rim so touching nodes stay separable. */}
                {isTag ? (
                  <rect
                    x={point.x - radius * 0.8}
                    y={point.y - radius * 0.8}
                    width={radius * 1.6}
                    height={radius * 1.6}
                    transform={`rotate(45 ${point.x} ${point.y})`}
                    {...shape}
                  />
                ) : (
                  <circle cx={point.x} cy={point.y} r={radius} {...shape} />
                )}
                {showLabel ? (
                  <text
                    x={point.x}
                    y={point.y + radius + 13 * unit}
                    textAnchor="middle"
                    fontSize={11 * unit}
                    fill={selected ? LABEL_SELECTED : isTag ? TAG_NODE_COLOR : LABEL_IDLE}
                    stroke={CANVAS_BG}
                    strokeWidth={4 * unit}
                    paintOrder="stroke"
                    style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" }}
                  >
                    {truncate(node.label, 26)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
