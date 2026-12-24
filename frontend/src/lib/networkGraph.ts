import type { NetworkLink, NetworkNode } from "../components/NetworkCanvas";
import type { TagNetworkNode } from "../types";

const TAG_PREFIX = "tag-";

export const isTagNode = (id: string) => id.startsWith(TAG_PREFIX);

/** Draws each shared tag as a hub, which stays readable where linking every pair would not. */
export function buildTagHubs(
  indicators: TagNetworkNode[],
  bridgeTags: string[],
  nodeId: (indicatorId: number) => string,
): { nodes: NetworkNode[]; links: NetworkLink[] } {
  const bridges = new Set(bridgeTags);
  return {
    nodes: bridgeTags.map((name) => ({ id: `${TAG_PREFIX}${name}`, label: name, kind: "tag" })),
    links: indicators.flatMap((indicator) =>
      indicator.tags
        .filter((tag) => bridges.has(tag.name))
        .map((tag) => ({ source: nodeId(indicator.id), target: `${TAG_PREFIX}${tag.name}`, tone: "tag" as const })),
    ),
  };
}
