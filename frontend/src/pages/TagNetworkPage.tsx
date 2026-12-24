import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { SectionCard } from "../components/SectionCard";
import { TagNetworkGraph } from "../components/TagNetworkGraph";
import { fetchTagNetwork, fetchTags } from "../lib/api";
import { formatDate, formatType } from "../lib/format";
import type { Tag, TagNetworkNode, TagNetworkResponse } from "../types";

const DEPTH_OPTIONS = [
  { value: 0, label: "This tag only" },
  { value: 1, label: "1 step outside" },
  { value: 2, label: "2 steps outside" },
  { value: 3, label: "3 steps outside" },
];

export function TagNetworkPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tags, setTags] = useState<Tag[]>([]);
  const [network, setNetwork] = useState<TagNetworkResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const selectedTag = searchParams.get("tag") ?? "";
  const depthParam = Number(searchParams.get("depth"));
  const depth = DEPTH_OPTIONS.some((option) => option.value === depthParam) ? depthParam : 0;
  const viaTags = searchParams.get("via_tags") === "1";
  const taggedNodes = network?.nodes.filter((node) => node.depth === 0) ?? [];

  useEffect(() => {
    void fetchTags()
      .then(setTags)
      .catch(() => setTags([]));
  }, []);

  useEffect(() => {
    if (!selectedTag) {
      setNetwork(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchTagNetwork(selectedTag, depth, viaTags)
      .then((response) => {
        if (!cancelled) setNetwork(response);
      })
      .catch((requestError: Error) => {
        if (cancelled) return;
        setNetwork(null);
        setError(requestError.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTag, depth, viaTags]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    setSearchParams(next);
  }

  const openIndicator = (indicatorId: number) => navigate(`/indicators/${indicatorId}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg bg-panel px-5 py-4">
        <label className="flex min-w-[260px] flex-col gap-1.5">
          <span className="label">Tag</span>
          <select value={selectedTag} onChange={(event) => updateParam("tag", event.target.value)} className="field">
            <option value="">Select a tag</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.name}>
                {tag.name} ({tag.usage_count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">Range</span>
          <select
            value={depth}
            onChange={(event) => updateParam("depth", event.target.value === "0" ? "" : event.target.value)}
            className="field"
          >
            {DEPTH_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label
          className="flex items-center gap-1.5 pb-2 text-xs text-muted"
          title="Also follow tags carried by at most 30 indicators. Broader tags are ignored."
        >
          <input
            type="checkbox"
            checked={viaTags}
            onChange={(event) => updateParam("via_tags", event.target.checked ? "1" : "")}
          />
          Follow shared tags
        </label>
        {network?.truncated ? (
          <p className="pb-2 text-xs text-warn">Too many indicators; showing the nearest.</p>
        ) : null}
      </div>

      {error ? <p className="rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}

      {!selectedTag && !error ? (
        <EmptyState title="Choose a tag" description="Select a tag above to inspect the indicators sharing it." />
      ) : null}

      {loading ? <p className="text-sm text-muted">Loading tag network…</p> : null}

      {network && !loading ? (
        <>
          <SectionCard title={`Network: ${network.tag_name}`}>
            {network.nodes.length === 0 ? (
              <EmptyState title="No indicators for this tag" description="This tag is not attached to any indicator." />
            ) : (
              <TagNetworkGraph
                tagName={network.tag_name}
                nodes={network.nodes}
                edges={network.edges}
                bridgeTags={network.bridge_tags}
                onOpenTag={(name) => updateParam("tag", name)}
                onOpenIndicator={openIndicator}
              />
            )}
          </SectionCard>

          {network.nodes.length > 0 ? (
            <SectionCard title="Added over time" description="When indicators with this tag were first saved.">
              <TagNetworkTimeline nodes={taggedNodes} />
            </SectionCard>
          ) : null}

          <SectionCard title={`Indicators (${network.nodes.length})`}>
            {network.nodes.length === 0 ? (
              <EmptyState title="Nothing to list" description="The selected tag has no attached indicators." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b border-lineSoft text-left text-xs text-muted">
                      <th className="px-2 py-1.5 font-medium">Type</th>
                      <th className="px-2 py-1.5 font-medium">Value</th>
                      <th className="px-2 py-1.5 font-medium">Tags</th>
                      <th className="px-2 py-1.5 font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {network.nodes.map((node) => (
                      <tr
                        key={node.id}
                        onClick={() => openIndicator(node.id)}
                        className="cursor-pointer border-b border-lineSoft/60 last:border-0 hover:bg-panelSoft"
                      >
                        <td className="px-2 py-2 align-top font-mono text-xs text-muted">{formatType(node.type)}
                          {node.depth > 0 ? <span className="block text-subtle">outside tag</span> : null}
                        </td>
                        <td className="max-w-xl px-2 py-2 align-top">
                          <p className="break-all font-mono text-xs text-text">{node.normalized_value}</p>
                          {node.note ? <p className="mt-0.5 line-clamp-1 text-xs text-muted">{node.note}</p> : null}
                        </td>
                        <td className="px-2 py-2 align-top font-mono text-xs text-muted">
                          {node.tags.length > 0 ? node.tags.map((tag) => tag.name).join(", ") : "—"}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 align-top text-xs text-muted">
                          {formatDate(node.updated_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}

function TagNetworkTimeline({ nodes }: { nodes: TagNetworkNode[] }) {
  const sortedNodes = [...nodes].sort(
    (left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime(),
  );
  const buckets = buildDailyBuckets(sortedNodes);
  if (buckets.length === 0) {
    return <p className="text-sm text-muted">No dates to plot.</p>;
  }

  const maxCount = Math.max(...buckets.map((bucket) => bucket.count), 1);
  const chartWidth = 960;
  const chartHeight = 180;
  const padding = { top: 12, right: 10, bottom: 28, left: 34 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const slot = plotWidth / buckets.length;
  const barWidth = Math.max(2, slot - (buckets.length > 45 ? 1.5 : 4));
  const labelInterval = buckets.length > 60 ? 14 : buckets.length > 30 ? 7 : buckets.length > 14 ? 3 : 1;
  const yTicks = [maxCount, Math.round(maxCount / 2), 0];

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        {formatDate(sortedNodes[0].created_at)} → {formatDate(sortedNodes[sortedNodes.length - 1].created_at)} ·{" "}
        {buckets.length} days
      </p>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="min-w-[640px]" style={{ height: 180 }}>
          {yTicks.map((tick) => {
            const y = padding.top + plotHeight - (tick / maxCount) * plotHeight;
            return (
              <g key={tick}>
                <line x1={padding.left} x2={chartWidth - padding.right} y1={y} y2={y} stroke="#2b303b" />
                <text x={padding.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#8b93a3">
                  {tick}
                </text>
              </g>
            );
          })}

          {buckets.map((bucket, index) => {
            const x = padding.left + slot * index + (slot - barWidth) / 2;
            const barHeight = (bucket.count / maxCount) * plotHeight;
            const showLabel = index === 0 || index === buckets.length - 1 || index % labelInterval === 0;
            return (
              <g key={bucket.date}>
                {bucket.count > 0 ? (
                  <rect x={x} y={padding.top + plotHeight - barHeight} width={barWidth} height={barHeight} fill="#5a9fd4">
                    <title>{`${bucket.date}: ${bucket.count}`}</title>
                  </rect>
                ) : null}
                {showLabel ? (
                  <text x={x + barWidth / 2} y={chartHeight - 10} textAnchor="middle" fontSize="11" fill="#8b93a3">
                    {formatShortDate(bucket.date)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function buildDailyBuckets(nodes: TagNetworkNode[]) {
  if (nodes.length === 0) {
    return [];
  }
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const day = node.created_at.slice(0, 10);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  const start = parseDateOnly(nodes[0].created_at.slice(0, 10));
  const end = parseDateOnly(nodes[nodes.length - 1].created_at.slice(0, 10));
  const buckets: Array<{ date: string; count: number }> = [];
  for (const cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const date = cursor.toISOString().slice(0, 10);
    buckets.push({ date, count: counts.get(date) ?? 0 });
  }
  return buckets;
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function formatShortDate(value: string): string {
  const [, month, day] = value.split("-");
  return `${month}/${day}`;
}
