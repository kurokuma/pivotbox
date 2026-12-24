import { FormEvent, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { ScoreSelect } from "../components/ScoreSelect";
import { SectionCard } from "../components/SectionCard";
import { fetchIndicatorForEdit, fetchTags, updateIndicator } from "../lib/api";
import { joinTagNames, parseTagNames } from "../lib/format";
import type { IndicatorEdit, Tag } from "../types";

const TAG_PREFIX_SUGGESTIONS = ["campaign-", "case-", "theme-", "status-", "group-"];

export function EditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [item, setItem] = useState<IndicatorEdit | null>(null);
  const [existingTags, setExistingTags] = useState<Tag[]>([]);
  const [note, setNote] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [scores, setScores] = useState({ suspicious: 0, confidence: 0, priority: 0 });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    setError(null);
    void fetchIndicatorForEdit(Number(id))
      .then((indicatorResponse) => {
        setItem(indicatorResponse);
        setNote(indicatorResponse.note);
        setTagInput(joinTagNames(indicatorResponse.tags).join(", "));
        setScores({
          suspicious: indicatorResponse.suspicious_score,
          confidence: indicatorResponse.confidence_score,
          priority: indicatorResponse.priority_score,
        });
      })
      .catch((requestError: Error) => {
        setError(requestError.message);
        return null;
      });

    void fetchTags()
      .then((tagsResponse) => setExistingTags(tagsResponse))
      .catch(() => setExistingTags([]));
  }, [id]);

  const parsedTags = useMemo(() => parseTagNames(tagInput), [tagInput]);

  const activeTagFragment = useMemo(() => {
    const parts = tagInput.split(",");
    return parts[parts.length - 1]?.trim().toLowerCase() ?? "";
  }, [tagInput]);

  const tagSuggestions = useMemo(() => {
    if (!activeTagFragment) {
      return [];
    }

    const selected = new Set(parsedTags);
    return existingTags
      .map((tag) => tag.name)
      .filter((name) => !selected.has(name))
      .filter((name) => name.includes(activeTagFragment))
      .slice(0, 10);
  }, [activeTagFragment, existingTags, parsedTags]);

  function appendTag(nextTag: string) {
    if (parsedTags.includes(nextTag)) {
      return;
    }
    setTagInput([...parsedTags, nextTag].join(", "));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!id || !item) return;

    setSaving(true);
    setError(null);
    try {
      await updateIndicator(Number(id), {
        note,
        suspicious_score: scores.suspicious,
        confidence_score: scores.confidence,
        priority_score: scores.priority,
        tags: parsedTags,
      });
      navigate(`/indicators/${id}`, { state });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  if (error && !item) {
    return <EmptyState title="Failed to load indicator" description={error} />;
  }

  if (!item) {
    return <p className="text-sm text-muted">Loading editor…</p>;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <SectionCard title="Edit indicator" description={item.normalized_value}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="flex flex-col gap-1.5">
            <span className="label">Note</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="field min-h-36"
              placeholder="Analyst notes, hypotheses, and next pivots."
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="label">Tags (comma separated)</span>
            <input
              value={tagInput}
              onChange={(event) => setTagInput(event.target.value)}
              className="field font-mono"
              placeholder="campaign-fake-login, theme-phishing, status-needs-review"
            />
          </label>

          {tagSuggestions.length > 0 ? (
            <div>
              <p className="label mb-1.5">Existing tags matching “{activeTagFragment}”</p>
              <div className="flex flex-wrap gap-1.5">
                {tagSuggestions.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => appendTag(tag)}
                    className="rounded border border-accentSoft bg-accent/10 px-2 py-0.5 font-mono text-xs text-accent hover:bg-accent/20"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <p className="label mb-1.5">Prefixes for grouping</p>
              <div className="flex flex-wrap gap-1.5">
                {TAG_PREFIX_SUGGESTIONS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => appendTag(tag)}
                    className="rounded-md bg-panelSoft px-2 py-0.5 font-mono text-xs text-muted hover:border-accent hover:text-text"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <ScoreSelect
              label="Suspicious"
              value={scores.suspicious}
              onChange={(value) => setScores((current) => ({ ...current, suspicious: value }))}
            />
            <ScoreSelect
              label="Confidence"
              value={scores.confidence}
              onChange={(value) => setScores((current) => ({ ...current, confidence: value }))}
            />
            <ScoreSelect
              label="Priority"
              value={scores.priority}
              onChange={(value) => setScores((current) => ({ ...current, priority: value }))}
            />
          </div>

          {error ? <p className="text-sm text-danger">{error}</p> : null}

          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? "Saving…" : "Save changes"}
            </button>
            <button type="button" onClick={() => navigate(`/indicators/${id}`, { state })} className="btn">
              Cancel
            </button>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}
