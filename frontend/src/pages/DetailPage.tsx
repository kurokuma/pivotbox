import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { RelationMap } from "../components/RelationMap";
import { SectionCard } from "../components/SectionCard";
import { TagChip } from "../components/TagChip";
import { TypeLabel } from "../components/TypeLabel";
import {
  createIndicator,
  createIndicatorRelation,
  createIndicatorRelationsByTag,
  deleteIndicator,
  deleteIndicatorRelation,
  fetchIndicator,
  fetchTags,
  sanitizeExternalUrl,
  updateIndicator,
} from "../lib/api";
import { formatDate, parseTagNames } from "../lib/format";
import type { ExtractedIOC, Indicator, IntakeBatch, RelatedIndicator, Tag } from "../types";

export function DetailPage() {
  const { id } = useParams();
  return <IndicatorDetails key={id} id={Number(id)} />;
}

function IndicatorDetails({ id }: { id: number }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [item, setItem] = useState<Indicator | null>(null);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savingIocKey, setSavingIocKey] = useState<string | null>(null);
  const [savingAllExtracted, setSavingAllExtracted] = useState(false);
  const [deletingRelatedId, setDeletingRelatedId] = useState<number | null>(null);
  const [manualRelationInput, setManualRelationInput] = useState("");
  const [manualRelationTags, setManualRelationTags] = useState("");
  const [linkFeedback, setLinkFeedback] = useState<{ role: "status" | "alert"; text: string } | null>(null);
  const relationInputRef = useRef<HTMLInputElement>(null);
  const [linkingManualRelation, setLinkingManualRelation] = useState(false);
  const [selectedBulkTag, setSelectedBulkTag] = useState("");
  const [linkingTagGroup, setLinkingTagGroup] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [savingTags, setSavingTags] = useState(false);

  useEffect(() => {
    if (!id) return;
    setError(null);
    void fetchIndicator(id)
      .then((indicatorResponse) => {
        setItem(indicatorResponse);
        setSelectedBulkTag(indicatorResponse.tags[0]?.name ?? "");
      })
      .catch((requestError: Error) => {
        setError(requestError.message);
        return null;
      });

    void fetchTags()
      .then((tagsResponse) => setAvailableTags(tagsResponse))
      .catch(() => setAvailableTags([]));
  }, [id]);

  if (error && !item) {
    return <EmptyState title="Failed to load indicator" description={error} />;
  }

  if (!item) {
    return <p className="text-sm text-muted">Loading indicator…</p>;
  }

  const savedIocKeys = new Set(item.related_indicators.map((ioc) => `${ioc.type}:${ioc.normalized_value}`));
  const pendingIocs = item.extracted_iocs.filter((ioc) => !savedIocKeys.has(`${ioc.type}:${ioc.normalized_value}`));
  const intakeBatch = (location.state as { intakeBatch?: IntakeBatch } | null)?.intakeBatch ?? [];
  const batchPosition = intakeBatch.findIndex((entry) => entry.id === id);
  const previous = intakeBatch[batchPosition - 1];
  const next = intakeBatch[batchPosition + 1];

  async function handleDelete() {
    const currentItem = item;
    if (!currentItem) {
      return;
    }

    if (!window.confirm(`Delete indicator "${currentItem.normalized_value}"?`)) {
      return;
    }

    setDeleting(true);
    setError(null);
    try {
      await deleteIndicator(currentItem.id);
      navigate("/history");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Delete failed");
      setDeleting(false);
    }
  }

  async function handleAddExtractedIoc(ioc: ExtractedIOC) {
    const currentItem = item;
    if (!currentItem) {
      return;
    }

    setSavingIocKey(`${ioc.type}:${ioc.normalized_value}`);
    setError(null);
    try {
      await createIndicator({
        raw_value: ioc.raw_value,
        note: "",
        suspicious_score: 0,
        confidence_score: 0,
        priority_score: 0,
        tags: currentItem.tags.map((tag) => tag.name),
      });
      setItem(await fetchIndicator(currentItem.id));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to save related IOC");
    } finally {
      setSavingIocKey(null);
    }
  }

  async function handleDeleteRelatedIndicator(related: RelatedIndicator) {
    const currentItem = item;
    if (!currentItem) {
      return;
    }
    if (related.matched_on !== "manual") {
      navigate(`/indicators/${related.id}`);
      return;
    }
    if (!window.confirm(`Remove manual relation to "${related.normalized_value}"?`)) {
      return;
    }

    setDeletingRelatedId(related.id);
    setError(null);
    try {
      const updated = await deleteIndicatorRelation(currentItem.id, related.id);
      setItem(updated);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to remove related IOC");
    } finally {
      setDeletingRelatedId(null);
    }
  }

  async function handleManualRelationSubmit() {
    const currentItem = item;
    if (!currentItem || linkingManualRelation || !manualRelationInput.trim()) {
      return;
    }
    setLinkingManualRelation(true);
    setLinkFeedback(null);
    try {
      const updated = await createIndicatorRelation(
        currentItem.id,
        manualRelationInput.trim(),
        parseTagNames(manualRelationTags),
      );
      setItem(updated);
      setManualRelationInput("");
      setManualRelationTags("");
      setLinkFeedback({ role: "status", text: "IOC linked." });
      relationInputRef.current?.focus();
    } catch (requestError) {
      setLinkFeedback({
        role: "alert",
        text: requestError instanceof Error ? requestError.message : "Failed to add related IOC",
      });
    } finally {
      setLinkingManualRelation(false);
    }
  }

  async function handleBulkRelationByTag() {
    const currentItem = item;
    if (!currentItem || !selectedBulkTag) {
      return;
    }

    setLinkingTagGroup(true);
    setError(null);
    try {
      const updated = await createIndicatorRelationsByTag(currentItem.id, selectedBulkTag);
      setItem(updated);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to connect IOC by tag");
    } finally {
      setLinkingTagGroup(false);
    }
  }

  async function saveTags(nextTags: string[]) {
    const currentItem = item;
    if (!currentItem) {
      return;
    }

    setSavingTags(true);
    setError(null);
    try {
      const updated = await updateIndicator(currentItem.id, {
        note: currentItem.note,
        suspicious_score: currentItem.suspicious_score,
        confidence_score: currentItem.confidence_score,
        priority_score: currentItem.priority_score,
        tags: nextTags,
      });
      setItem(updated);
      setTagDraft("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to update tags");
    } finally {
      setSavingTags(false);
    }
  }

  async function handleAddTag() {
    const currentItem = item;
    const normalized = tagDraft.trim().toLowerCase();
    if (!currentItem || !normalized) {
      return;
    }

    const currentTags = currentItem.tags.map((tag) => tag.name);
    if (currentTags.includes(normalized)) {
      setTagDraft("");
      return;
    }

    await saveTags([...currentTags, normalized]);
  }

  async function handleRemoveTag(tagName: string) {
    const currentItem = item;
    if (!currentItem) {
      return;
    }

    await saveTags(currentItem.tags.map((tag) => tag.name).filter((name) => name !== tagName));
  }

  async function handleAddAllExtractedIocs() {
    const currentItem = item;
    if (!currentItem || pendingIocs.length === 0) {
      return;
    }

    setSavingAllExtracted(true);
    setError(null);
    try {
      for (const ioc of pendingIocs) {
        await createIndicator({
          raw_value: ioc.raw_value,
          note: "",
          suspicious_score: 0,
          confidence_score: 0,
          priority_score: 0,
          tags: currentItem.tags.map((tag) => tag.name),
        });
      }
      const refreshed = await fetchIndicator(currentItem.id);
      setItem(refreshed);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to save all extracted IOC");
    } finally {
      setSavingAllExtracted(false);
    }
  }

  const tagSuggestions = availableTags
    .map((tag) => tag.name)
    .filter((name) => !item.tags.some((current) => current.name === name))
    .filter((name) => (tagDraft.trim() ? name.includes(tagDraft.trim().toLowerCase()) : false))
    .slice(0, 10);

  const scores = [
    { label: "Suspicious", value: item.suspicious_score },
    { label: "Confidence", value: item.confidence_score },
    { label: "Priority", value: item.priority_score },
  ];

  return (
    <div className="space-y-4">
      {batchPosition >= 0 && intakeBatch.length > 1 ? (
        <nav aria-label="Intake batch" className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>Intake batch · {batchPosition + 1} of {intakeBatch.length}</span>
          {previous ? (
            <Link to={`/indicators/${previous.id}`} state={location.state} title={previous.normalized_value} className="btn">
              Previous IOC
            </Link>
          ) : null}
          {next ? (
            <Link to={`/indicators/${next.id}`} state={location.state} title={next.normalized_value} className="btn">
              Next IOC
            </Link>
          ) : null}
        </nav>
      ) : null}

      <section className="rounded-lg bg-panel px-5 py-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-80">
            <TypeLabel type={item.type} />
            <h1
              className={`mt-1.5 whitespace-pre-wrap break-all font-mono font-medium text-text ${
                item.normalized_value.length > 90 ? "text-base" : "text-2xl"
              }`}
            >
              {item.normalized_value}
            </h1>
            {item.raw_value !== item.normalized_value ? (
              <p className="mt-1 break-all font-mono text-xs text-subtle">raw: {item.raw_value}</p>
            ) : null}
          </div>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => navigate(`/indicators/${item.id}/edit`, { state: location.state })}
              className="btn"
            >
              Edit
            </button>
            <button type="button" onClick={() => void handleDelete()} disabled={deleting} className="btn btn-danger">
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {item.tags.map((tag) => (
            <span key={tag.id} className="inline-flex items-center overflow-hidden rounded bg-raised text-sm">
              <button
                type="button"
                onClick={() => navigate(`/history?tag=${encodeURIComponent(tag.name)}`)}
                className="py-1 pl-2.5 pr-1 text-text hover:text-accent"
              >
                {tag.name}
              </button>
              <button
                type="button"
                onClick={() => void handleRemoveTag(tag.name)}
                disabled={savingTags}
                aria-label={`Remove tag ${tag.name}`}
                title={`Remove ${tag.name}`}
                className="py-1 pl-1 pr-2 text-subtle hover:text-danger disabled:opacity-50"
              >
                ×
              </button>
            </span>
          ))}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleAddTag();
            }}
            className="flex items-center gap-1"
          >
            <input
              aria-label="Add a tag"
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value)}
              className="field w-40 py-1"
              placeholder="Add a tag"
            />
            {tagDraft.trim() ? (
              <button type="submit" disabled={savingTags} className="btn py-1">
                {savingTags ? "Saving…" : "Add"}
              </button>
            ) : null}
          </form>
        </div>
        {tagSuggestions.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tagSuggestions.map((tagName) => (
              <button
                key={tagName}
                type="button"
                onClick={() => setTagDraft(tagName)}
                className="rounded border border-accentSoft bg-accent/10 px-2 py-0.5 font-mono text-xs text-accent hover:bg-accent/20"
              >
                {tagName}
              </button>
            ))}
          </div>
        ) : null}

        {item.note ? (
          <p className="mt-4 max-w-4xl whitespace-pre-wrap break-words text-base leading-6 text-text">{item.note}</p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
          <span>Added {formatDate(item.created_at)}</span>
          <span>Updated {formatDate(item.updated_at)}</span>
          {scores.map((score) => (
            <span key={score.label}>
              {score.label} <span className={score.value > 0 ? "font-medium text-warn" : ""}>{score.value}</span>
            </span>
          ))}
        </div>

        {item.external_links.length > 0 ? (
          <div role="group" aria-label="External research links" className="mt-4 flex flex-wrap items-center gap-1.5">
            {item.external_links.map((link) => (
              <a
                key={link.url}
                href={sanitizeExternalUrl(link.url)}
                onClick={(event) => {
                  if (sanitizeExternalUrl(link.url) === "#") {
                    event.preventDefault();
                  }
                }}
                target="_blank"
                rel="noreferrer"
                className="btn"
              >
                {link.label}
              </a>
            ))}
          </div>
        ) : null}
      </section>

      {error ? <p className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}

      <SectionCard title="Connections">
        <div className="mb-4">
          <RelationMap
            primary={{ label: item.normalized_value, type: item.type, id: item.id }}
            extractedIocs={pendingIocs}
            relatedIndicators={item.related_indicators}
            onOpenIndicator={(indicatorId) => navigate(`/indicators/${indicatorId}`)}
            onOpenTag={(name) => navigate(`/tag-network?tag=${encodeURIComponent(name)}`)}
            onAddExtractedIoc={(ioc) => void handleAddExtractedIoc(ioc)}
            onDeleteRelatedIndicator={(related) => void handleDeleteRelatedIndicator(related)}
          />
        </div>

        <div className={`grid gap-5 ${pendingIocs.length > 0 ? "md:grid-cols-2" : ""}`}>
          <div>
            <p className="label mb-1.5">Saved connections ({item.related_indicators.length})</p>
            {item.related_indicators.length === 0 ? (
              <p className="rounded-md bg-panelSoft px-2.5 py-2 text-xs text-muted">
                No saved indicator matches this item or its embedded IOC.
              </p>
            ) : (
              <ul className="space-y-1">
                {item.related_indicators.map((related) => (
                  <li
                    key={related.id}
                    className="flex items-center gap-3 rounded-md bg-panelSoft px-2.5 py-1"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/indicators/${related.id}`)}
                      title={`Linked via ${related.matched_on}`}
                      className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-left hover:text-accent"
                    >
                      <TypeLabel type={related.type} className="w-28 shrink-0" />
                      <span className="min-w-0 flex-1 break-all font-mono text-sm">{related.normalized_value}</span>
                    </button>
                    {related.tag_names.length > 0 ? (
                      <div className="hidden max-w-[40%] flex-wrap justify-end gap-1 md:flex">
                        {related.tag_names.map((name) => <TagChip key={name} name={name} />)}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void handleDeleteRelatedIndicator(related)}
                      disabled={deletingRelatedId === related.id}
                      className={`shrink-0 rounded px-2 py-1 text-xs text-subtle disabled:opacity-50 ${
                        related.matched_on === "manual"
                          ? "hover:bg-danger/10 hover:text-danger"
                          : "hover:bg-accent/10 hover:text-accent"
                      }`}
                    >
                      {deletingRelatedId === related.id
                        ? "Removing…"
                        : related.matched_on === "manual"
                          ? "Remove"
                          : "Open"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {pendingIocs.length > 0 ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <p className="label">Unsaved extracted IOCs ({pendingIocs.length})</p>
                {pendingIocs.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => void handleAddAllExtractedIocs()}
                    disabled={savingAllExtracted}
                    className="btn px-2 py-1 text-xs"
                  >
                    {savingAllExtracted ? "Saving…" : "Add all"}
                  </button>
                ) : null}
              </div>
              <ul className="space-y-1">
                {pendingIocs.map((ioc) => {
                  const key = `${ioc.type}:${ioc.normalized_value}`;
                  return (
                    <li
                      key={key}
                      className="flex items-center gap-2 rounded-md bg-panelSoft px-2.5 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <TypeLabel type={ioc.type} />
                        <p className="break-all font-mono text-sm text-text">{ioc.normalized_value}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleAddExtractedIoc(ioc)}
                        disabled={savingIocKey === key}
                        className="btn shrink-0 px-2 py-1 text-xs"
                      >
                        {savingIocKey === key ? "Saving…" : "Add"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="mt-6 border-t border-lineSoft pt-4">
          <h3 className="mb-3 text-sm font-medium text-text">Add a connection</h3>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleManualRelationSubmit();
            }}
            className="space-y-1.5"
          >
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <label className="flex flex-col gap-1.5">
                <span className="label">IOC to link</span>
                <input
                  ref={relationInputRef}
                  value={manualRelationInput}
                  onChange={(event) => {
                    setManualRelationInput(event.target.value);
                    setLinkFeedback(null);
                  }}
                  readOnly={linkingManualRelation}
                  className="field font-mono"
                  placeholder="Sample hash, domain, URL, or IP"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="label">Tags for linked IOC</span>
                <input
                  value={manualRelationTags}
                  onChange={(event) => setManualRelationTags(event.target.value)}
                  readOnly={linkingManualRelation}
                  className="field font-mono"
                  placeholder="malware-family, file-type"
                  aria-describedby="linked-tags-help"
                />
              </label>
              <button type="submit" disabled={linkingManualRelation || !manualRelationInput.trim()} className="btn btn-primary">
                {linkingManualRelation ? "Linking…" : "Link"}
              </button>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <p id="linked-tags-help" className="text-muted">
                Separate tags with commas. Tags from this IOC are also applied.
              </p>
              {linkFeedback ? (
                <p role={linkFeedback.role} className={linkFeedback.role === "alert" ? "text-danger" : "text-ok"}>
                  {linkFeedback.text}
                </p>
              ) : null}
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-end gap-2">
            <label className="flex min-w-44 flex-col gap-1.5">
              <span className="label">Link existing IOCs by tag</span>
              <select
                value={selectedBulkTag}
                onChange={(event) => setSelectedBulkTag(event.target.value)}
                className="field"
              >
                <option value="">Select a tag</option>
                {availableTags.map((tag) => (
                  <option key={tag.id} value={tag.name}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => void handleBulkRelationByTag()}
              disabled={linkingTagGroup || !selectedBulkTag}
              className="btn shrink-0"
            >
              {linkingTagGroup ? "Linking…" : "Link by tag"}
            </button>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Extracted attributes">
        <pre className="overflow-x-auto rounded-md bg-bg p-3 font-mono text-xs text-muted">
          {JSON.stringify(item.extracted, null, 2)}
        </pre>
      </SectionCard>
    </div>
  );
}
