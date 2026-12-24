import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { SectionCard } from "../components/SectionCard";
import { fetchCorrelation, fetchTrends } from "../lib/api";
import { formatType } from "../lib/format";
import { typeColor } from "../lib/typeColors";
import type {
  AnalysisCorrelationResponse,
  AnalysisDailyTypeCount,
  AnalysisTagMomentum,
  AnalysisTagPair,
  AnalysisTrendsResponse,
  AnalysisSharedHost,
  IndicatorType,
} from "../types";

const RANGE_OPTIONS = [7, 30, 90] as const;

export function AnalysisPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState<(typeof RANGE_OPTIONS)[number]>(30);
  const [trends, setTrends] = useState<AnalysisTrendsResponse | null>(null);
  const [correlation, setCorrelation] = useState<AnalysisCorrelationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    void fetchTrends(days)
      .then(setTrends)
      .catch((requestError: Error) => setError(requestError.message));
  }, [days]);

  useEffect(() => {
    void fetchCorrelation(25, 2)
      .then(setCorrelation)
      .catch((requestError: Error) => setError(requestError.message));
  }, []);

  if (error) {
    return <EmptyState title="Failed to load analysis" description={error} />;
  }

  if (!trends || !correlation) {
    return <p className="text-sm text-muted">Loading analysis…</p>;
  }

  return (
    <div className="space-y-4">
      <SectionCard
        title="Intake by type"
        description={`New indicators per day over the last ${days} days, split by type.`}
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
        <StackedIntake daily={trends.daily} types={trends.types} />
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Tag momentum"
          description={`Tags moving most between the last ${days} days and the ${days} before.`}
        >
          <TagMomentumList
            items={trends.tag_momentum}
            onSelect={(tag) => navigate(`/tag-network?tag=${encodeURIComponent(tag)}`)}
          />
        </SectionCard>

        <SectionCard
          title="Tag co-occurrence"
          description="Tag pairs sharing indicators. Lift above 1 means they appear together more than chance."
        >
          <TagPairList
            pairs={correlation.tag_pairs}
            onSelect={(tag) => navigate(`/tag-network?tag=${encodeURIComponent(tag)}`)}
          />
        </SectionCard>
      </div>

      <SectionCard
        title="Shared hosts"
        description="Indicators pointing at the same host. Often one campaign seen from several angles."
      >
        <SharedHostList hosts={correlation.shared_hosts} onOpen={(id) => navigate(`/indicators/${id}`)} />
      </SectionCard>
    </div>
  );
}

function StackedIntake({ daily, types }: { daily: AnalysisDailyTypeCount[]; types: string[] }) {
  const maxTotal = Math.max(...daily.map((day) => day.total), 1);
  const chartWidth = 960;
  const chartHeight = 220;
  const padding = { top: 12, right: 10, bottom: 30, left: 34 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const slot = plotWidth / daily.length;
  const barWidth = Math.max(2, slot - (daily.length > 45 ? 1.5 : 4));
  const labelInterval = daily.length > 45 ? 10 : daily.length > 14 ? 5 : 2;
  const yTicks = [maxTotal, Math.round(maxTotal / 2), 0];

  if (daily.every((day) => day.total === 0)) {
    return <EmptyState title="No intake in this range" description="Nothing was added during the selected period." />;
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="min-w-[640px]" style={{ height: 220 }}>
          {yTicks.map((tick) => {
            const y = padding.top + plotHeight - (tick / maxTotal) * plotHeight;
            return (
              <g key={tick}>
                <line x1={padding.left} x2={chartWidth - padding.right} y1={y} y2={y} stroke="#2b303b" />
                <text x={padding.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#8b93a3">
                  {tick}
                </text>
              </g>
            );
          })}

          {daily.map((day, index) => {
            const x = padding.left + slot * index + (slot - barWidth) / 2;
            let cursorY = padding.top + plotHeight;
            const showLabel = index === 0 || index === daily.length - 1 || index % labelInterval === 0;

            return (
              <g key={day.date}>
                {types.map((type) => {
                  const count = day.counts[type] ?? 0;
                  if (count === 0) {
                    return null;
                  }
                  const barHeight = (count / maxTotal) * plotHeight;
                  cursorY -= barHeight;
                  return (
                    <rect
                      key={type}
                      x={x}
                      y={cursorY}
                      width={barWidth}
                      height={barHeight}
                      fill={typeColor(type)}
                    >
                      <title>{`${day.date} · ${formatType(type as IndicatorType)}: ${count}`}</title>
                    </rect>
                  );
                })}
                {showLabel ? (
                  <text
                    x={x + barWidth / 2}
                    y={chartHeight - 12}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#8b93a3"
                  >
                    {formatShortDate(day.date)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
        {types.map((type) => (
          <span key={type} className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ backgroundColor: typeColor(type) }}
            />
            {formatType(type as IndicatorType)}
          </span>
        ))}
      </div>
    </div>
  );
}

function TagMomentumList({
  items,
  onSelect,
}: {
  items: AnalysisTagMomentum[];
  onSelect: (tag: string) => void;
}) {
  const movers = items.filter((item) => item.delta !== 0);
  if (movers.length === 0) {
    return <EmptyState title="No movement" description="No tag changed volume between the two periods." />;
  }

  const maxDelta = Math.max(...movers.map((item) => Math.abs(item.delta)), 1);

  return (
    <ul className="space-y-1">
      {movers.slice(0, 12).map((item) => (
        <li key={item.tag}>
          <button
            type="button"
            onClick={() => onSelect(item.tag)}
            className="flex w-full items-center gap-3 rounded px-2 py-1.5 text-left hover:bg-panelSoft"
          >
            <span className="w-40 shrink-0 truncate font-mono text-xs text-text">{item.tag}</span>
            <span className="relative flex h-1.5 flex-1 items-center">
              <span
                className="h-1.5 rounded-sm"
                style={{
                  width: `${(Math.abs(item.delta) / maxDelta) * 100}%`,
                  backgroundColor: item.delta > 0 ? "#5fae7f" : "#d3646d",
                }}
              />
            </span>
            <span className="w-24 shrink-0 text-right font-mono text-xs text-muted">
              {item.previous_count} → {item.recent_count}
            </span>
            <span
              className={`w-10 shrink-0 text-right font-mono text-xs ${
                item.delta > 0 ? "text-ok" : "text-danger"
              }`}
            >
              {item.delta > 0 ? `+${item.delta}` : item.delta}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function TagPairList({ pairs, onSelect }: { pairs: AnalysisTagPair[]; onSelect: (tag: string) => void }) {
  if (pairs.length === 0) {
    return <EmptyState title="No pairs yet" description="No two tags share an indicator so far." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-lineSoft text-left text-xs text-muted">
            <th className="px-2 py-1.5 font-medium">Tag pair</th>
            <th className="px-2 py-1.5 text-right font-medium">Shared</th>
            <th className="px-2 py-1.5 text-right font-medium">Lift</th>
          </tr>
        </thead>
        <tbody>
          {pairs.slice(0, 12).map((pair) => (
            <tr key={`${pair.source}|${pair.target}`} className="border-b border-lineSoft/60 last:border-0">
              <td className="px-2 py-1.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelect(pair.source)}
                    className="font-mono text-xs text-text hover:text-accent"
                  >
                    {pair.source}
                  </button>
                  <span className="text-subtle">+</span>
                  <button
                    type="button"
                    onClick={() => onSelect(pair.target)}
                    className="font-mono text-xs text-text hover:text-accent"
                  >
                    {pair.target}
                  </button>
                </span>
              </td>
              <td className="px-2 py-1.5 text-right font-mono text-xs text-muted">
                {pair.count}
                <span className="text-subtle">
                  {" "}
                  / {pair.source_count}·{pair.target_count}
                </span>
              </td>
              <td
                className={`px-2 py-1.5 text-right font-mono text-xs ${
                  pair.lift >= 2 ? "text-accent" : "text-muted"
                }`}
              >
                {pair.lift.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SharedHostList({ hosts, onOpen }: { hosts: AnalysisSharedHost[]; onOpen: (id: number) => void }) {
  if (hosts.length === 0) {
    return (
      <EmptyState
        title="No shared hosts"
        description="No two URL or domain indicators resolve to the same host yet."
      />
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {hosts.map((host) => (
        <div key={host.host} className="rounded-md bg-panelSoft p-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate font-mono text-sm text-text">{host.host}</p>
            <span className="shrink-0 font-mono text-xs text-muted">{host.count}</span>
          </div>
          <ul className="mt-2 space-y-1">
            {host.members.slice(0, 6).map((member) => (
              <li key={member.id}>
                <button
                  type="button"
                  onClick={() => onOpen(member.id)}
                  className="block w-full truncate text-left font-mono text-xs text-muted hover:text-accent"
                  title={member.normalized_value}
                >
                  {member.normalized_value}
                </button>
              </li>
            ))}
            {host.members.length > 6 ? (
              <li className="text-xs text-subtle">+{host.members.length - 6} more</li>
            ) : null}
          </ul>
        </div>
      ))}
    </div>
  );
}

function formatShortDate(value: string): string {
  const [, month, day] = value.split("-");
  return `${month}/${day}`;
}
