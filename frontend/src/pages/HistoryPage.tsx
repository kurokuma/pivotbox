import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { IndicatorTable } from "../components/IndicatorTable";
import { SectionCard } from "../components/SectionCard";
import { deleteIndicator, fetchIndicators, fetchTags } from "../lib/api";
import type { IndicatorSummary, Tag } from "../types";

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 25;
const NOTE_FILTER_OPTIONS = ["", "filled", "empty"] as const;

const TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "All types" },
  { value: "ipv4", label: "IPv4" },
  { value: "ipv6", label: "IPv6" },
  { value: "domain", label: "Domain" },
  { value: "url", label: "URL" },
  { value: "hash_md5", label: "Hash MD5" },
  { value: "hash_sha1", label: "Hash SHA1" },
  { value: "hash_sha256", label: "Hash SHA256" },
  { value: "email", label: "Email" },
  { value: "x_account", label: "X account" },
  { value: "package_candidate", label: "Package" },
  { value: "unknown", label: "Unknown" },
];

export function HistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<IndicatorSummary[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const query = searchParams.get("q") ?? "";
  const type = searchParams.get("type") ?? "";
  const tag = searchParams.get("tag") ?? "";
  const noteParam = searchParams.get("note") ?? "";
  const note = NOTE_FILTER_OPTIONS.includes(noteParam as (typeof NOTE_FILTER_OPTIONS)[number]) ? noteParam : "";
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const pageSizeParam = Number(searchParams.get("limit") ?? String(DEFAULT_PAGE_SIZE));
  const pageSize = PAGE_SIZE_OPTIONS.includes(pageSizeParam as (typeof PAGE_SIZE_OPTIONS)[number])
    ? pageSizeParam
    : DEFAULT_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    void Promise.all([
      fetchIndicators({
        q: query || undefined,
        type: type || undefined,
        tag: tag || undefined,
        note: note === "empty" || note === "filled" ? note : undefined,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
      fetchTags(),
    ])
      .then(([indicatorResponse, tagResponse]) => {
        setItems(indicatorResponse.items);
        setTotal(indicatorResponse.total);
        setTags(tagResponse);
      })
      .catch((requestError: Error) => setError(requestError.message));
  }, [page, pageSize, query, type, tag, note]);

  function updateFilterParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    next.set("page", "1");
    setSearchParams(next);
  }

  function updatePage(nextPage: number) {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(Math.min(Math.max(1, nextPage), totalPages)));
    setSearchParams(next);
  }

  async function handleDelete(id: number, value: string) {
    if (!window.confirm(`Delete indicator "${value}"?`)) {
      return;
    }

    try {
      await deleteIndicator(id);
      setItems((current) => current.filter((item) => item.id !== id));
      setTotal((current) => Math.max(0, current - 1));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Delete failed");
    }
  }

  const pager = (
    <div className="flex items-center gap-1.5 text-xs text-muted">
      <button type="button" onClick={() => updatePage(page - 1)} disabled={page <= 1} className="btn px-2 py-1 text-xs">
        Prev
      </button>
      <span className="font-mono">
        {page} / {totalPages}
      </span>
      <button
        type="button"
        onClick={() => updatePage(page + 1)}
        disabled={page >= totalPages}
        className="btn px-2 py-1 text-xs"
      >
        Next
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-lg bg-panel px-5 py-4 md:grid-cols-[2fr_1fr_1fr_1fr_100px]">
        <label className="flex flex-col gap-1.5">
          <span className="label">Keyword</span>
          <input
            value={query}
            onChange={(event) => updateFilterParam("q", event.target.value)}
            className="field"
            placeholder="Value or note"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">Type</span>
          <select value={type} onChange={(event) => updateFilterParam("type", event.target.value)} className="field">
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">Tag</span>
          <select value={tag} onChange={(event) => updateFilterParam("tag", event.target.value)} className="field">
            <option value="">All tags</option>
            {tags.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">Note</span>
          <select value={note} onChange={(event) => updateFilterParam("note", event.target.value)} className="field">
            <option value="">Any</option>
            <option value="filled">Has note</option>
            <option value="empty">No note</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="label">Rows</span>
          <select
            value={pageSize}
            onChange={(event) => updateFilterParam("limit", event.target.value)}
            className="field"
          >
            {PAGE_SIZE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      <SectionCard title={`${total.toLocaleString()} indicators`} action={total > 0 ? pager : null}>
        {error ? <p className="mb-2 text-sm text-danger">{error}</p> : null}
        {items.length === 0 ? (
          <EmptyState title="No matching indicators" description="Adjust the filters, or add something from Home." />
        ) : (
          <>
            <IndicatorTable
              items={items}
              dateField="updated_at"
              onDelete={(item) => void handleDelete(item.id, item.normalized_value)}
            />

            <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted">
              <span>
                Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
              </span>
              {pager}
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
