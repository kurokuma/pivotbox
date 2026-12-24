import { useEffect, useMemo, useState } from "react";

import { NetworkCanvas, type NetworkLink, type NetworkNode } from "./NetworkCanvas";
import { NetworkLegend } from "./NetworkLegend";
import { TagChip } from "./TagChip";
import { formatType } from "../lib/format";
import { buildTagHubs, isTagNode } from "../lib/networkGraph";
import type { TagNetworkEdge, TagNetworkNode } from "../types";

interface TagNetworkGraphProps {
  tagName: string;
  nodes: TagNetworkNode[];
  edges: TagNetworkEdge[];
  bridgeTags: string[];
  onOpenTag: (name: string) => void;
  onOpenIndicator: (id: number) => void;
}

export function TagNetworkGraph({ tagName, nodes, edges, bridgeTags, onOpenTag, onOpenIndicator }: TagNetworkGraphProps) {
  const hubs = useMemo(() => buildTagHubs(nodes, bridgeTags, String), [nodes, bridgeTags]);

  const canvasNodes = useMemo<NetworkNode[]>(
    () => [
      ...nodes.map((node) => ({
        id: String(node.id),
        label: node.normalized_value,
        kind: node.type,
        hollow: node.depth > 0,
      })),
      ...hubs.nodes,
    ],
    [nodes, hubs],
  );

  const canvasLinks = useMemo<NetworkLink[]>(
    () => [
      ...edges.map<NetworkLink>((edge) => ({
        source: String(edge.source_id),
        target: String(edge.target_id),
        label: edge.relation_types.join(", "),
        tone: "saved",
      })),
      ...hubs.links,
    ],
    [edges, hubs],
  );

  const [selectedId, setSelectedId] = useState<string | null>(canvasNodes[0]?.id ?? null);

  useEffect(() => {
    setSelectedId((current) =>
      current && canvasNodes.some((node) => node.id === current) ? current : canvasNodes[0]?.id ?? null,
    );
  }, [canvasNodes]);

  const selectedNode = nodes.find((node) => String(node.id) === selectedId) ?? null;
  const selectedTagName =
    selectedId && isTagNode(selectedId) ? canvasNodes.find((node) => node.id === selectedId)?.label ?? null : null;
  const connectedCount = canvasLinks.filter((link) => link.source === selectedId || link.target === selectedId).length;
  const outsideCount = nodes.filter((node) => node.depth > 0).length;

  const isolatedCount = useMemo(() => {
    const connected = new Set<string>();
    for (const edge of canvasLinks) {
      connected.add(edge.source);
      connected.add(edge.target);
    }
    return canvasNodes.filter((node) => !connected.has(node.id)).length;
  }, [canvasNodes, canvasLinks]);

  function openById(id: string) {
    if (isTagNode(id)) {
      const label = canvasNodes.find((node) => node.id === id)?.label;
      if (label) onOpenTag(label);
    } else {
      onOpenIndicator(Number(id));
    }
  }

  return (
    <div className="space-y-3">
      <NetworkCanvas
        nodes={canvasNodes}
        links={canvasLinks}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onOpen={openById}
        height={520}
      />

      <NetworkLegend nodes={canvasNodes} hollowLabel="Outside this tag" />

      <p className="text-xs text-muted">
        Tag <span className="font-mono text-text">{tagName}</span> · {nodes.length - outsideCount} indicators
        {outsideCount > 0 ? ` + ${outsideCount} outside the tag` : ""} · {edges.length} links
        {isolatedCount > 0 ? ` · ${isolatedCount} with no link yet` : ""}
      </p>

      <div className="rounded-md bg-panelSoft p-3">
        {selectedNode ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-xs text-muted">{formatType(selectedNode.type)}</p>
              <p className="mt-1 break-all font-mono text-sm text-text">{selectedNode.normalized_value}</p>
              <p className="mt-1 text-xs text-muted">
                {connectedCount} connection{connectedCount === 1 ? "" : "s"} in this view
                {selectedNode.depth > 0 ? ` · outside this tag, ${selectedNode.depth} step${selectedNode.depth === 1 ? "" : "s"} away` : ""}
              </p>
              {selectedNode.note ? (
                <p className="mt-2 whitespace-pre-wrap text-xs text-muted">{selectedNode.note}</p>
              ) : null}
              {selectedNode.tags.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedNode.tags.map((tag) => (
                    <TagChip key={tag.id} name={tag.name} />
                  ))}
                </div>
              ) : null}
            </div>
            <button type="button" onClick={() => onOpenIndicator(selectedNode.id)} className="btn">
              Open
            </button>
          </div>
        ) : selectedTagName ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-xs text-muted">TAG</p>
              <p className="mt-1 break-all font-mono text-sm text-text">{selectedTagName}</p>
              <p className="mt-1 text-xs text-muted">Shared by {connectedCount} indicators in this view</p>
            </div>
            <button type="button" onClick={() => onOpenTag(selectedTagName)} className="btn">
              Open tag
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted">Select a node to inspect it.</p>
        )}
      </div>
    </div>
  );
}
