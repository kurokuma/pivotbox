import { useEffect, useMemo, useState } from "react";

import { NetworkCanvas, type NetworkLink, type NetworkNode } from "./NetworkCanvas";
import { NetworkLegend } from "./NetworkLegend";
import { TagChip } from "./TagChip";
import { fetchIndicatorNetwork } from "../lib/api";
import { formatType } from "../lib/format";
import { buildTagHubs, isTagNode } from "../lib/networkGraph";
import type { ExtractedIOC, IndicatorNetworkResponse, IndicatorType, RelatedIndicator } from "../types";

interface PrimaryNode {
  label: string;
  type: IndicatorType;
  /** Set once the indicator is saved; enables following relations further out. */
  id?: number;
}

interface RelationMapProps {
  primary: PrimaryNode;
  extractedIocs: ExtractedIOC[];
  relatedIndicators: RelatedIndicator[];
  onOpenIndicator?: (id: number) => void;
  onOpenTag?: (name: string) => void;
  onAddExtractedIoc?: (ioc: ExtractedIOC) => void;
  onDeleteRelatedIndicator?: (indicator: RelatedIndicator) => void;
}

const PRIMARY_ID = "primary";
const RELATED_PREFIX = "history-";
const DEPTH_OPTIONS = [1, 2, 3] as const;

const extractedId = (ioc: ExtractedIOC) => `input-${ioc.type}-${ioc.normalized_value}`;
const relatedId = (id: number) => `${RELATED_PREFIX}${id}`;

export function RelationMap({
  primary,
  extractedIocs,
  relatedIndicators,
  onOpenIndicator,
  onOpenTag,
  onAddExtractedIoc,
  onDeleteRelatedIndicator,
}: RelationMapProps) {
  const { id: primaryId, label: primaryLabel, type: primaryType } = primary;
  const [depth, setDepth] = useState<(typeof DEPTH_OPTIONS)[number]>(2);
  const [viaTags, setViaTags] = useState(true);
  const [loaded, setLoaded] = useState<{ key: string; network: IndicatorNetworkResponse } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refetched when relatedIndicators changes, so links just added or removed show up.
  useEffect(() => {
    if (primaryId === undefined) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchIndicatorNetwork(primaryId, depth, viaTags)
      .then((network) => {
        if (!cancelled) setLoaded({ key: `${depth}-${viaTags}`, network });
      })
      .catch((requestError: Error) => {
        if (!cancelled) setError(requestError.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [primaryId, depth, viaTags, relatedIndicators]);

  const network = loaded?.network ?? null;

  const { nodes, links } = useMemo(() => {
    const nextNodes: NetworkNode[] = [{ id: PRIMARY_ID, label: primaryLabel, kind: primaryType, primary: true }];
    const nextLinks: NetworkLink[] = [];

    if (network) {
      const nodeId = (id: number) => (id === primaryId ? PRIMARY_ID : relatedId(id));
      for (const node of network.nodes) {
        if (node.id !== primaryId) {
          nextNodes.push({ id: relatedId(node.id), label: node.normalized_value, kind: node.type });
        }
      }
      for (const edge of network.edges) {
        nextLinks.push({
          source: nodeId(edge.source_id),
          target: nodeId(edge.target_id),
          label: edge.relation_types.join(", "),
          tone: "saved",
        });
      }
      const hubs = buildTagHubs(network.nodes, network.bridge_tags, nodeId);
      nextNodes.push(...hubs.nodes);
      nextLinks.push(...hubs.links);
    } else {
      // Preview of unsaved input, or the wider network has not arrived yet.
      for (const related of relatedIndicators) {
        nextNodes.push({ id: relatedId(related.id), label: related.normalized_value, kind: related.type });
        nextLinks.push({
          source: PRIMARY_ID,
          target: relatedId(related.id),
          label: related.matched_on,
          tone: "saved",
        });
      }
    }

    for (const ioc of extractedIocs) {
      nextNodes.push({ id: extractedId(ioc), label: ioc.normalized_value, kind: ioc.type, hollow: true });
      nextLinks.push({ source: PRIMARY_ID, target: extractedId(ioc), label: "embedded", tone: "embedded" });
    }
    return { nodes: nextNodes, links: nextLinks };
  }, [network, primaryId, primaryLabel, primaryType, extractedIocs, relatedIndicators]);

  const [selectedId, setSelectedId] = useState<string>(PRIMARY_ID);

  useEffect(() => {
    setSelectedId((current) => (nodes.some((node) => node.id === current) ? current : PRIMARY_ID));
  }, [nodes]);

  const selectedNode = nodes.find((node) => node.id === selectedId) ?? nodes[0];
  const selectedExtracted = extractedIocs.find((ioc) => extractedId(ioc) === selectedId) ?? null;
  const selectedRelated = relatedIndicators.find((related) => relatedId(related.id) === selectedId) ?? null;
  const selectedDistant = network?.nodes.find((node) => relatedId(node.id) === selectedId) ?? null;
  const selectedTags = selectedDistant?.tags.map((tag) => tag.name) ?? selectedRelated?.tag_names ?? [];
  const selectedIsTag = isTagNode(selectedNode.id);
  const openableId = selectedRelated?.id ?? selectedDistant?.id;

  function describeSelection(): string {
    if (selectedIsTag) {
      const count = links.filter((link) => link.target === selectedNode.id).length;
      return `Shared by ${count} indicators in this view`;
    }
    if (selectedRelated) {
      if (selectedRelated.matched_on !== "manual") {
        return `Saved match via ${selectedRelated.matched_on}`;
      }
      return selectedRelated.relation_type.startsWith("tag:")
        ? `Manual relation from ${selectedRelated.relation_type}`
        : "Manual relation";
    }
    if (selectedDistant) {
      return `${selectedDistant.depth} step${selectedDistant.depth === 1 ? "" : "s"} away, not linked directly`;
    }
    return selectedExtracted ? "Found in this indicator's input, not saved yet" : "The indicator you are viewing";
  }

  function openById(id: string) {
    const node = nodes.find((item) => item.id === id);
    if (node && isTagNode(id)) {
      onOpenTag?.(node.label);
    } else if (id.startsWith(RELATED_PREFIX)) {
      onOpenIndicator?.(Number(id.slice(RELATED_PREFIX.length)));
    }
  }

  return (
    <div className="space-y-3">
      {primaryId !== undefined ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
          <div role="group" aria-label="Steps to follow" className="flex items-center gap-1">
            <span className="mr-1">Steps</span>
            {DEPTH_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={depth === option}
                onClick={() => setDepth(option)}
                className={`btn px-2.5 py-1 text-xs ${depth === option ? "btn-active" : ""}`}
              >
                {option}
              </button>
            ))}
          </div>
          <label
            className="flex items-center gap-1.5"
            title="Also follow tags carried by at most 30 indicators. Broader tags are ignored."
          >
            <input type="checkbox" checked={viaTags} onChange={(event) => setViaTags(event.target.checked)} />
            Follow shared tags
          </label>
          {loading ? <span role="status">Loading…</span> : null}
          {error ? <span role="alert" className="text-danger">Could not load the wider network: {error}</span> : null}
          {network?.truncated ? <span className="text-warn">Too many indicators; showing the nearest.</span> : null}
        </div>
      ) : null}

      <NetworkCanvas
        // A different range is a different graph: lay it out afresh.
        key={loaded?.key ?? "direct"}
        nodes={nodes}
        links={links}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onOpen={openById}
        pinnedId={PRIMARY_ID}
      />

      <NetworkLegend nodes={nodes} hollowLabel="Not saved yet" />

      <div className="flex flex-wrap items-start justify-between gap-3 rounded-md bg-panelSoft p-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-muted">
            {selectedIsTag ? "TAG" : formatType(selectedNode.kind as IndicatorType)}
          </p>
          <p className="mt-1 break-all font-mono text-sm text-text">{selectedNode.label}</p>
          <p className="mt-1 text-xs text-muted">{describeSelection()}</p>
          {selectedTags.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {selectedTags.map((name) => (
                <TagChip key={name} name={name} />
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedIsTag && onOpenTag ? (
            <button type="button" onClick={() => onOpenTag(selectedNode.label)} className="btn">
              Open tag
            </button>
          ) : null}
          {selectedId !== PRIMARY_ID && openableId !== undefined && onOpenIndicator ? (
            <button type="button" onClick={() => onOpenIndicator(openableId)} className="btn">
              Open
            </button>
          ) : null}
          {selectedExtracted && onAddExtractedIoc ? (
            <button type="button" onClick={() => onAddExtractedIoc(selectedExtracted)} className="btn btn-primary">
              Add
            </button>
          ) : null}
          {selectedRelated?.matched_on === "manual" && onDeleteRelatedIndicator ? (
            <button type="button" onClick={() => onDeleteRelatedIndicator(selectedRelated)} className="btn btn-danger">
              Remove
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
