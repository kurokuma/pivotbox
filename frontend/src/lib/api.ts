import type {
  AnalysisCorrelationResponse,
  AnalysisTrendsResponse,
  CreateIndicatorPayload,
  IndicatorEdit,
  Indicator,
  IndicatorListResponse,
  IndicatorNetworkResponse,
  ParseResponse,
  StatsResponse,
  TagCleanupResponse,
  TagNetworkResponse,
  Tag,
  UpdateIndicatorPayload,
} from "../types";

// The API is served from the same origin as this build, so a relative base is
// enough in production and the dev server proxies it (see vite.config.ts).
const API_BASE_URL = "/api";

export function sanitizeExternalUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return "#";
  }
  return "#";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed with status ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function parseValue(value: string): Promise<ParseResponse> {
  return request<ParseResponse>("/parse", {
    method: "POST",
    body: JSON.stringify({ value }),
  });
}

/** Returns the page title as a tag name, read through Jina Reader by the server. */
export async function fetchPageTitleTag(value: string): Promise<string | null> {
  const response = await fetch(`${API_BASE_URL}/page-title`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value }),
  });
  const body = (await response.json().catch(() => null)) as { tag?: string | null; detail?: unknown } | null;
  if (!response.ok) {
    throw new Error(typeof body?.detail === "string" ? body.detail : "Could not read the page");
  }
  return body?.tag ?? null;
}

export function createIndicator(payload: CreateIndicatorPayload): Promise<Indicator> {
  return request<Indicator>("/indicators", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateIndicator(id: number, payload: UpdateIndicatorPayload): Promise<Indicator> {
  return request<Indicator>(`/indicators/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteIndicator(id: number): Promise<void> {
  return request<void>(`/indicators/${id}`, {
    method: "DELETE",
  });
}

export function createIndicatorRelation(id: number, rawValue: string, tags: string[]): Promise<Indicator> {
  return request<Indicator>(`/indicators/${id}/relations`, {
    method: "POST",
    body: JSON.stringify({ raw_value: rawValue, tags }),
  });
}

export function deleteIndicatorRelation(id: number, relatedId: number): Promise<Indicator> {
  return request<Indicator>(`/indicators/${id}/relations/${relatedId}`, {
    method: "DELETE",
  });
}

export function createIndicatorRelationsByTag(id: number, tagName: string): Promise<Indicator> {
  return request<Indicator>(`/indicators/${id}/relations/by-tag`, {
    method: "POST",
    body: JSON.stringify({ tag_name: tagName }),
  });
}

export function fetchIndicator(id: number): Promise<Indicator> {
  return request<Indicator>(`/indicators/${id}`);
}

export function fetchIndicatorForEdit(id: number): Promise<IndicatorEdit> {
  return request<IndicatorEdit>(`/indicators/${id}/edit`);
}

export function fetchIndicators(params?: {
  q?: string;
  type?: string;
  tag?: string;
  note?: "empty" | "filled";
  limit?: number;
  offset?: number;
}): Promise<IndicatorListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.q) searchParams.set("q", params.q);
  if (params?.type) searchParams.set("type", params.type);
  if (params?.tag) searchParams.set("tag", params.tag);
  if (params?.note) searchParams.set("note", params.note);
  if (params?.limit !== undefined) searchParams.set("limit", String(params.limit));
  if (params?.offset !== undefined) searchParams.set("offset", String(params.offset));

  const query = searchParams.toString();
  return request<IndicatorListResponse>(`/indicators${query ? `?${query}` : ""}`);
}

export function fetchTags(): Promise<Tag[]> {
  return request<Tag[]>("/tags");
}

export function fetchStats(days = 7): Promise<StatsResponse> {
  const searchParams = new URLSearchParams({ days: String(days) });
  return request<StatsResponse>(`/stats?${searchParams.toString()}`);
}

export function fetchCorrelation(limit = 25, minCount = 2): Promise<AnalysisCorrelationResponse> {
  const searchParams = new URLSearchParams({ limit: String(limit), min_count: String(minCount) });
  return request<AnalysisCorrelationResponse>(`/analysis/correlation?${searchParams.toString()}`);
}

export function fetchTrends(days = 30): Promise<AnalysisTrendsResponse> {
  const searchParams = new URLSearchParams({ days: String(days) });
  return request<AnalysisTrendsResponse>(`/analysis/trends?${searchParams.toString()}`);
}

export function fetchIndicatorNetwork(id: number, depth: number, viaTags: boolean): Promise<IndicatorNetworkResponse> {
  const searchParams = new URLSearchParams({ depth: String(depth), via_tags: String(viaTags) });
  return request<IndicatorNetworkResponse>(`/indicators/${id}/network?${searchParams.toString()}`);
}

export function fetchTagNetwork(tagName: string, depth: number, viaTags: boolean): Promise<TagNetworkResponse> {
  const searchParams = new URLSearchParams({ tag: tagName, depth: String(depth), via_tags: String(viaTags) });
  return request<TagNetworkResponse>(`/tags/network?${searchParams.toString()}`);
}

export function deleteUnusedTags(): Promise<TagCleanupResponse> {
  return request<TagCleanupResponse>("/tags/unused", {
    method: "DELETE",
  });
}
