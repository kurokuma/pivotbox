import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { EmptyState } from "../components/EmptyState";
import { IndicatorTable } from "../components/IndicatorTable";
import { RelationMap } from "../components/RelationMap";
import { SectionCard } from "../components/SectionCard";
import { TypeLabel } from "../components/TypeLabel";
import { createIndicator, deleteUnusedTags, fetchIndicators, fetchPageTitleTag, fetchTags, parseValue } from "../lib/api";
import { formatType, parseTagNames } from "../lib/format";
import type { Indicator, IndicatorSummary, IntakeBatch, ParseResponse, Tag } from "../types";

type IntakeLine = { line: number; value: string };

type PageTitle = { status: "loading" | "done" | "failed"; tag: string; message?: string };

type IntakeResult = IntakeLine &
  (
    | { kind: "preview"; indicator: ParseResponse }
    | { kind: "saved"; indicator: Indicator }
    | { kind: "error"; message: string }
  );

function parseLines(text: string): IntakeLine[] {
  return text
    .split(/\r\n?|\n/)
    .map((line, index): IntakeLine => {
      const value = line.trim();
      const markdownUrl = value.match(/^\[.*?\]\(((?:https?|hxxps?):\/\/[^\s()]+)\)$/i)?.[1];
      return { line: index + 1, value: markdownUrl ?? value };
    })
    .filter(({ value }) => value.length > 0);
}

// The server decides what is really a URL; this only skips obvious non-URLs.
function mayBeUrl(value: string): boolean {
  return value.includes("/") && !/\s/.test(value);
}

export function HomePage() {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [note, setNote] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [results, setResults] = useState<IntakeResult[]>([]);
  const [recent, setRecent] = useState<IndicatorSummary[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(false);
  const [cleaningTags, setCleaningTags] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pageTitles, setPageTitles] = useState<Record<string, PageTitle>>({});
  const titleRequests = useRef(new Map<string, Promise<string>>());
  // The title currently placed in the Tags field, so it can leave with its URL.
  const placedTitle = useRef<{ value: string; tag: string } | null>(null);

  const lines = parseLines(input);
  const soleValue = lines.length === 1 ? lines[0].value : null;
  const soleTitle = soleValue === null ? undefined : pageTitles[soleValue];
  const urlValues = [...new Set(lines.map(({ value }) => value).filter((value) => value in pageTitles))];
  const firstResult = results[0];
  const preview = results.length === 1 && firstResult?.kind === "preview" ? firstResult.indicator : null;
  const savedById = new Map<number, string>();
  for (const result of results) {
    if (result.kind === "saved") {
      savedById.set(result.indicator.id, result.indicator.normalized_value);
    }
  }
  const intakeBatch: IntakeBatch = Array.from(savedById, ([id, normalized_value]) => ({ id, normalized_value }));

  useEffect(() => {
    void loadSidebarData();
  }, []);

  // One URL: its title goes straight into the Tags field, where it can be edited.
  // Several lines share that field, so there each title stays with its own URL.
  useEffect(() => {
    const placed = placedTitle.current;
    if (placed && placed.value !== soleValue) {
      placedTitle.current = null;
      setTagInput((current) => {
        const names = parseTagNames(current);
        return names.includes(placed.tag) ? names.filter((name) => name !== placed.tag).join(", ") : current;
      });
    }
    if (soleValue !== null && soleTitle?.status === "done" && soleTitle.tag && placedTitle.current === null) {
      const tag = soleTitle.tag;
      placedTitle.current = { value: soleValue, tag };
      setTagInput((current) => {
        const names = parseTagNames(current);
        return names.includes(tag) ? current : [...names, tag].join(", ");
      });
    }
  }, [soleValue, soleTitle?.status, soleTitle?.tag]);

  function lookUpTitle(value: string): Promise<string> {
    if (!mayBeUrl(value)) {
      return Promise.resolve("");
    }
    const existing = titleRequests.current.get(value);
    if (existing) {
      return existing;
    }

    setPageTitles((current) => ({ ...current, [value]: { status: "loading", tag: "" } }));
    const request = fetchPageTitleTag(value).then(
      (tag) => {
        setPageTitles((current) => ({ ...current, [value]: { status: "done", tag: tag ?? "" } }));
        return tag ?? "";
      },
      (requestError: unknown) => {
        const message = requestError instanceof Error ? requestError.message : "Could not read the page";
        setPageTitles((current) => ({ ...current, [value]: { status: "failed", tag: "", message } }));
        return "";
      },
    );
    titleRequests.current.set(value, request);
    return request;
  }

  function retryTitle(value: string) {
    titleRequests.current.delete(value);
    void lookUpTitle(value);
  }

  async function loadSidebarData() {
    try {
      const [indicatorResponse, tagResponse] = await Promise.all([fetchIndicators({ limit: 10 }), fetchTags()]);
      setRecent(indicatorResponse.items);
      setTags(tagResponse.slice(0, 16));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to load sidebar data");
    }
  }

  async function runIntake(action: "preview" | "save") {
    if (loading || lines.length === 0) {
      return;
    }

    setLoading(true);
    setError(null);
    setResults([]);
    const nextResults: IntakeResult[] = [];
    const intakeTags = parseTagNames(tagInput);
    // Read before waiting: a title that arrives from here on is not in `tagInput`.
    const titleInField = placedTitle.current?.value === soleValue;
    const foundTitles = action === "save" ? await Promise.all(lines.map(({ value }) => lookUpTitle(value))) : [];

    for (const [index, line] of lines.entries()) {
      try {
        if (action === "preview") {
          const indicator = await parseValue(line.value);
          nextResults.push({ ...line, kind: "preview", indicator });
        } else {
          // A title edited in the list wins over the one that was fetched.
          const edited = pageTitles[line.value]?.status === "done" ? pageTitles[line.value].tag : foundTitles[index];
          const titleTags = soleValue !== null && titleInField ? [] : parseTagNames(edited);
          const indicator = await createIndicator({
            raw_value: line.value,
            note: note.trim(),
            suspicious_score: 0,
            confidence_score: 0,
            priority_score: 0,
            tags: [...new Set([...intakeTags, ...titleTags])],
            register_url_host: true,
          });
          nextResults.push({ ...line, kind: "saved", indicator });
        }
      } catch (requestError) {
        const message = requestError instanceof Error ? requestError.message : "Request failed";
        nextResults.push({ ...line, kind: "error", message });
      }
    }
    setResults(nextResults);
    setLoading(false);
    const first = nextResults[0];
    if (nextResults.length === 1 && first?.kind === "saved") {
      navigate(`/indicators/${first.indicator.id}`);
    } else if (nextResults.some((result) => result.kind === "saved")) {
      void loadSidebarData();
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void runIntake("save");
  }

  async function handleDeleteUnusedTags() {
    if (!window.confirm("Delete all unused tags? Tags still attached to any indicator will be kept.")) {
      return;
    }

    setCleaningTags(true);
    setError(null);
    try {
      await deleteUnusedTags();
      await loadSidebarData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to delete unused tags");
    } finally {
      setCleaningTags(false);
    }
  }

  return (
    <div className="grid gap-4 items-start grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-4">
        <SectionCard title="Add indicators">
          <form className="space-y-3" onSubmit={handleSubmit}>
            <textarea
              aria-label="IOC input"
              className="field min-h-36 font-mono text-base"
              placeholder="Paste one IOC per line. URLs, IPs, domains, hashes, emails, @accounts and packages (npm:name) are supported."
              value={input}
              disabled={loading}
              onChange={(event) => {
                setInput(event.target.value);
                setResults([]);
                // A pasted URL is complete; a typed one is only known to be on blur.
                const inputType = (event.nativeEvent as InputEvent).inputType;
                if (inputType === "insertFromPaste" || inputType === "insertFromDrop") {
                  parseLines(event.target.value).forEach(({ value }) => void lookUpTitle(value));
                }
              }}
              onBlur={(event) => {
                lines.forEach(({ value }) => void lookUpTitle(value));
                if (!event.currentTarget.form?.contains(event.relatedTarget)) {
                  void runIntake("preview");
                }
              }}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="label">Note / Source</span>
                <textarea
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  disabled={loading}
                  className="field min-h-20"
                  placeholder="Reference URL or analyst note"
                />
              </label>
              <div className="space-y-1.5">
                <label className="flex flex-col gap-1.5">
                  <span className="label">Tags</span>
                  <input
                    value={tagInput}
                    onChange={(event) => setTagInput(event.target.value)}
                    disabled={loading}
                    className="field font-mono"
                    placeholder="case-name, phishing"
                    aria-describedby="intake-tags-help"
                  />
                </label>
                <p id="intake-tags-help" className="text-xs text-muted">
                  Use comma-separated tags. IPv4 or domain hosts are saved automatically with these tags.
                </p>
                {soleValue !== null && soleTitle && soleTitle.status !== "done" ? (
                  <TitleStatus title={soleTitle} onRetry={() => retryTitle(soleValue)} />
                ) : null}
              </div>
            </div>
            {lines.length > 1 && urlValues.length > 0 ? (
              <div className="space-y-1.5">
                <p className="label">Tags from page titles</p>
                <ul className="space-y-1.5">
                  {urlValues.map((value) => (
                    <li key={value} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-2">
                      <span className="break-all font-mono text-xs text-muted">{value}</span>
                      {pageTitles[value].status === "done" ? (
                        <input
                          aria-label={`Title tag for ${value}`}
                          value={pageTitles[value].tag}
                          disabled={loading}
                          onChange={(event) => {
                            const tag = event.target.value;
                            setPageTitles((current) => ({ ...current, [value]: { status: "done", tag } }));
                          }}
                          className="field py-1 font-mono"
                          placeholder="No title"
                        />
                      ) : (
                        <TitleStatus title={pageTitles[value]} onRetry={() => retryTitle(value)} />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={loading || lines.length === 0} className="btn btn-primary">
                {lines.length > 1 ? "Save IOCs" : "Save and open"}
              </button>
              <button
                type="button"
                onClick={() => void runIntake("preview")}
                disabled={loading || lines.length === 0}
                className="btn"
              >
                Preview
              </button>
              {loading ? <span role="status" className="text-xs text-muted">Processing…</span> : null}
              {error ? <span className="text-xs text-danger">{error}</span> : null}
            </div>
          </form>
        </SectionCard>

        {results.length > 0 && !preview ? (
          <SectionCard title={results.some((result) => result.kind === "saved") ? "Save results" : "Intake results"}>
            <ol className="space-y-2">
              {results.map((result) => (
                <li key={result.line} className="rounded-md bg-panelSoft px-2.5 py-2">
                  <p className="text-xs text-muted">
                    Line {result.line} · {result.kind === "error" ? "Error" : formatType(result.indicator.type)}
                  </p>
                  {result.kind === "error" ? (
                    <>
                      <p className="break-all font-mono text-sm text-text">{result.value}</p>
                      <p className="mt-1 break-words text-xs text-danger">{result.message}</p>
                    </>
                  ) : result.kind === "saved" ? (
                    <Link
                      to={`/indicators/${result.indicator.id}`}
                      state={intakeBatch.length > 1 ? { intakeBatch } : undefined}
                      className="break-all font-mono text-sm text-accent hover:underline"
                    >
                      {result.indicator.normalized_value}
                    </Link>
                  ) : (
                    <p className="break-all font-mono text-sm text-text">{result.indicator.normalized_value}</p>
                  )}
                </li>
              ))}
            </ol>
          </SectionCard>
        ) : null}

        {preview ? (
          <>
            <SectionCard
              title="Parse preview"
              action={<TypeLabel type={preview.type} />}
            >
              <p className="break-all font-mono text-lg text-text">{preview.normalized_value}</p>

              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div>
                  <p className="label mb-1">Extracted fields</p>
                  <pre className="overflow-x-auto rounded-md bg-bg p-3 font-mono text-xs text-muted">
                    {JSON.stringify(preview.extracted, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="label mb-1">Found in input ({preview.extracted_iocs.length})</p>
                  {preview.extracted_iocs.length === 0 ? (
                    <p className="rounded-md bg-panelSoft px-2.5 py-2 text-xs text-muted">
                      No secondary IOC was extracted.
                    </p>
                  ) : (
                    <ul className="max-h-48 space-y-1 overflow-y-auto">
                      {preview.extracted_iocs.map((ioc) => (
                        <li
                          key={`${ioc.type}:${ioc.normalized_value}`}
                          className="rounded-md bg-panelSoft px-2.5 py-1.5"
                        >
                          <TypeLabel type={ioc.type} />
                          <p className="break-all font-mono text-xs text-text">{ioc.normalized_value}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {preview.related_indicators.length > 0 ? (
                <div className="mt-3">
                  <p className="label mb-1">Already saved ({preview.related_indicators.length})</p>
                  <ul className="space-y-1">
                    {preview.related_indicators.map((match) => (
                      <li key={match.id}>
                        <button
                          type="button"
                          onClick={() => navigate(`/indicators/${match.id}`)}
                          className="w-full rounded-md bg-panelSoft px-2.5 py-1.5 text-left hover:bg-raised"
                        >
                          <span className="font-mono text-xs text-muted">
                            {formatType(match.type)} via {match.matched_on}
                          </span>
                          <p className="break-all font-mono text-xs text-text">{match.normalized_value}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </SectionCard>

            {preview.extracted_iocs.length > 0 || preview.related_indicators.length > 0 ? (
              <SectionCard title="Connections">
                <RelationMap
                  primary={{ label: preview.normalized_value, type: preview.type }}
                  extractedIocs={preview.extracted_iocs}
                  relatedIndicators={preview.related_indicators}
                  onOpenIndicator={(indicatorId) => navigate(`/indicators/${indicatorId}`)}
                />
              </SectionCard>
            ) : null}
          </>
        ) : null}

        <SectionCard
          title="Recently added"
          action={
            <Link className="text-sm text-accent hover:underline" to="/history">
              View all
            </Link>
          }
        >
          {recent.length === 0 ? (
            <EmptyState title="No indicators yet" description="Saved items show up here for quick reuse." />
          ) : (
            <IndicatorTable items={recent} dateField="created_at" />
          )}
        </SectionCard>
      </div>

      <SectionCard title="Top tags">
        {tags.length === 0 ? (
          <EmptyState title="No tags yet" description="Tags are created as you annotate indicators." />
        ) : (
          <ul className="-mx-2">
            {tags.map((tag) => (
              <li key={tag.id}>
                <Link
                  to={`/history?tag=${encodeURIComponent(tag.name)}`}
                  className="flex items-baseline justify-between gap-3 rounded px-2 py-1.5 text-sm text-text hover:bg-panelSoft hover:text-accent"
                >
                  <span className="min-w-0 truncate">{tag.name}</span>
                  <span className="shrink-0 tabular-nums text-xs text-muted">{tag.usage_count}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => void handleDeleteUnusedTags()}
          disabled={cleaningTags}
          className="btn-quiet-danger -ml-2 mt-3"
        >
          {cleaningTags ? "Cleaning…" : "Delete unused tags"}
        </button>
      </SectionCard>
    </div>
  );
}

function TitleStatus({ title, onRetry }: { title: PageTitle; onRetry: () => void }) {
  return title.status === "loading" ? (
    <p role="status" className="text-xs text-muted">Getting the page title…</p>
  ) : (
    <p role="status" className="text-xs text-warn">
      No title tag: {title.message}.{" "}
      <button type="button" onClick={onRetry} className="text-accent hover:underline">
        Retry
      </button>
    </p>
  );
}
