export interface Point {
  x: number;
  y: number;
}

export interface LayoutNodeInput {
  id: string;
}

export interface LayoutLinkInput {
  source: string;
  target: string;
}

interface LayoutOptions {
  width?: number;
  height?: number;
  pinned?: Record<string, Point>;
}

export const LAYOUT_WIDTH = 1000;
// Matches the wide, short frame the graph is shown in, so its width is used.
export const LAYOUT_HEIGHT = 430;

const MARGIN = 46;

// Repulsion is only summed for nearby pairs. Without this cutoff every node
// pushes every other node, the totals overwhelm the centring pull, and the
// whole graph is forced out against the edges of the frame.
const REPULSION_CUTOFF = 2.4;

/** Grows the canvas with the node count so crowding stays roughly constant. */
export function layoutSizeFor(count: number): { width: number; height: number } {
  const scale = Math.max(1, Math.sqrt(count / 40));
  return { width: Math.round(LAYOUT_WIDTH * scale), height: Math.round(LAYOUT_HEIGHT * scale) };
}

/**
 * Fruchterman-Reingold layout: nodes repel each other, links pull their ends
 * together, and a weak pull toward the middle keeps isolated nodes on screen.
 *
 * The result is deterministic — the same input always produces the same
 * positions — so re-rendering never reshuffles a graph the user is reading.
 */
export function computeForceLayout(
  nodes: LayoutNodeInput[],
  links: LayoutLinkInput[],
  options: LayoutOptions = {},
): Record<string, Point> {
  const count = nodes.length;
  const defaultSize = layoutSizeFor(count);
  const width = options.width ?? defaultSize.width;
  const height = options.height ?? defaultSize.height;
  const pinned = options.pinned ?? {};

  if (count === 0) {
    return {};
  }
  if (count === 1) {
    return { [nodes[0].id]: pinned[nodes[0].id] ?? { x: width / 2, y: height / 2 } };
  }

  // Big graphs settle enough in fewer passes; this keeps the cost bounded
  // because each pass compares every pair of nodes.
  const iterations = count > 200 ? 120 : count > 60 ? 180 : 260;
  const k = Math.sqrt((width * height) / count) * 0.82;
  const cutoff = k * REPULSION_CUTOFF;

  const positions = new Map<string, Point>();
  nodes.forEach((node, index) => {
    const fixed = pinned[node.id];
    if (fixed) {
      positions.set(node.id, { ...fixed });
      return;
    }
    // Seed on a ring with a varying radius so the first pass has no exact ties.
    const angle = (2 * Math.PI * index) / count;
    const radius = Math.min(width, height) * 0.32 * (0.6 + 0.4 * ((index % 3) / 2));
    positions.set(node.id, {
      x: width / 2 + Math.cos(angle) * radius,
      y: height / 2 + Math.sin(angle) * radius,
    });
  });

  const activeLinks = links.filter((link) => positions.has(link.source) && positions.has(link.target));

  let temperature = Math.min(width, height) * 0.08;
  const cooling = temperature / (iterations + 1);
  const displacement = new Map<string, Point>();

  for (let step = 0; step < iterations; step += 1) {
    for (const node of nodes) {
      displacement.set(node.id, { x: 0, y: 0 });
    }

    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const a = nodes[i].id;
        const b = nodes[j].id;
        const pa = positions.get(a)!;
        const pb = positions.get(b)!;
        let dx = pa.x - pb.x;
        let dy = pa.y - pb.y;
        let distance = Math.hypot(dx, dy);
        if (distance > cutoff) {
          continue;
        }
        if (distance < 0.01) {
          dx = 0.5 + (i % 5) * 0.1;
          dy = 0.4 + (j % 5) * 0.1;
          distance = Math.hypot(dx, dy);
        }
        const force = (k * k) / distance;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;
        const da = displacement.get(a)!;
        const db = displacement.get(b)!;
        da.x += fx;
        da.y += fy;
        db.x -= fx;
        db.y -= fy;
      }
    }

    for (const link of activeLinks) {
      const pa = positions.get(link.source)!;
      const pb = positions.get(link.target)!;
      const dx = pa.x - pb.x;
      const dy = pa.y - pb.y;
      const distance = Math.hypot(dx, dy) || 0.01;
      const force = (distance * distance) / k;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      const da = displacement.get(link.source)!;
      const db = displacement.get(link.target)!;
      da.x -= fx;
      da.y -= fy;
      db.x += fx;
      db.y += fy;
    }

    for (const node of nodes) {
      const position = positions.get(node.id)!;
      const delta = displacement.get(node.id)!;
      delta.x += (width / 2 - position.x) * 0.06;
      delta.y += (height / 2 - position.y) * 0.06;
    }

    for (const node of nodes) {
      if (pinned[node.id]) {
        continue;
      }
      const position = positions.get(node.id)!;
      const delta = displacement.get(node.id)!;
      const length = Math.hypot(delta.x, delta.y) || 1;
      const step2 = Math.min(length, temperature);
      position.x = clamp(position.x + (delta.x / length) * step2, MARGIN, width - MARGIN);
      position.y = clamp(position.y + (delta.y / length) * step2, MARGIN, height - MARGIN);
    }

    temperature = Math.max(temperature - cooling, 0.5);
  }

  return Object.fromEntries(positions);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
