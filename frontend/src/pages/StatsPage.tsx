import { useEffect, useState } from "react";

import { EmptyState } from "../components/EmptyState";
import { SectionCard } from "../components/SectionCard";
import { fetchStats } from "../lib/api";
import type { StatsCountItem, StatsDailyCount, StatsResponse } from "../types";

const RANGE_OPTIONS = [7, 30, 90] as const;

export function StatsPage() {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<(typeof RANGE_OPTIONS)[number]>(7);

  useEffect(() => {
    setError(null);
    void fetchStats(days)
      .then(setStats)
      .catch((requestError: Error) => setError(requestError.message));
  }, [days]);

  if (error) {
    return <EmptyState title="Failed to load stats" description={error} />;
  }

  if (!stats) {
    return <p className="text-sm text-muted">Loading stats…</p>;
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Indicators" value={stats.total_indicators} />
        <StatTile label="Tags" value={stats.total_tags} />
        <StatTile label="Relations" value={stats.total_relations} />
      </div>

      <SectionCard
        title="Daily additions"
        description={`Indicators added per day over the last ${days} days.`}
        action={
          <div className="flex items-center gap-1">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setDays(option)}
                className={`btn px-2.5 py-1 text-xs ${days === option ? "btn-active" : ""}`}
              >
                {option}d
              </button>
            ))}
          </div>
        }
      >
        <DailyAdditions items={stats.daily_added} />
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Indicators by type">
          <CountBars items={stats.by_type} emptyMessage="No indicators yet." />
        </SectionCard>

        <SectionCard title="Top tags">
          <CountBars items={stats.top_tags} emptyMessage="No tags yet." />
        </SectionCard>
      </div>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-panel px-5 py-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-text">{value.toLocaleString()}</p>
    </div>
  );
}

function DailyAdditions({ items }: { items: StatsDailyCount[] }) {
  const maxCount = Math.max(...items.map((item) => item.count), 1);
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const peak = items.reduce((current, item) => (item.count > current.count ? item : current), items[0] ?? { date: "", count: 0 });
  const chartWidth = 960;
  const chartHeight = 200;
  const padding = { top: 12, right: 10, bottom: 28, left: 34 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const labelInterval = items.length > 45 ? 10 : items.length > 14 ? 5 : 1;
  const points = items.map((item, index) => ({
    ...item,
    x: padding.left + (items.length === 1 ? plotWidth / 2 : (plotWidth * index) / (items.length - 1)),
    y: padding.top + plotHeight - (item.count / maxCount) * plotHeight,
    showXLabel: index === 0 || index === items.length - 1 || index % labelInterval === 0,
  }));
  const linePath = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const yTicks = [maxCount, Math.round(maxCount / 2), 0];

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        {total} added · peak {peak.count} on {formatShortDate(peak.date)}
      </p>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="min-w-[640px]" style={{ height: 200 }}>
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

          {linePath ? (
            <path d={linePath} fill="none" stroke="#5a9fd4" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
          ) : null}

          {points.map((point) => (
            <g key={point.date}>
              <circle cx={point.x} cy={point.y} r="2.5" fill="#5a9fd4">
                <title>{`${point.date}: ${point.count}`}</title>
              </circle>
              {point.showXLabel ? (
                <text x={point.x} y={chartHeight - 10} textAnchor="middle" fontSize="11" fill="#8b93a3">
                  {formatShortDate(point.date)}
                </text>
              ) : null}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

function CountBars({ items, emptyMessage }: { items: StatsCountItem[]; emptyMessage: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted">{emptyMessage}</p>;
  }

  const maxCount = Math.max(...items.map((item) => item.count), 1);

  return (
    <ul className="space-y-1">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-3 px-1 py-1">
          <span className="w-40 shrink-0 truncate font-mono text-xs text-text">{item.label}</span>
          <span className="flex h-1.5 flex-1 items-center">
            <span
              className="h-1.5 rounded-sm bg-accent"
              style={{ width: `${Math.max(2, (item.count / maxCount) * 100)}%` }}
            />
          </span>
          <span className="w-12 shrink-0 text-right font-mono text-xs text-muted">{item.count}</span>
        </li>
      ))}
    </ul>
  );
}

function formatShortDate(value: string): string {
  const [, month, day] = value.split("-");
  return `${month}/${day}`;
}
