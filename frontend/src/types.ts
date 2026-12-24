export type IndicatorType =
  | "ipv4"
  | "ipv6"
  | "domain"
  | "url"
  | "hash_md5"
  | "hash_sha1"
  | "hash_sha256"
  | "email"
  | "x_account"
  | "package_candidate"
  | "unknown";

export interface Tag {
  id: number;
  name: string;
  usage_count: number;
}

export interface TagCleanupResponse {
  deleted_count: number;
}

export interface TagNetworkNode {
  id: number;
  normalized_value: string;
  type: IndicatorType;
  note: string;
  created_at: string;
  updated_at: string;
  tags: Tag[];
  /** Steps from the starting indicators, which are 0. */
  depth: number;
}

export interface TagNetworkEdge {
  source_id: number;
  target_id: number;
  relation_types: string[];
}

export interface IndicatorNetworkResponse {
  nodes: TagNetworkNode[];
  edges: TagNetworkEdge[];
  truncated: boolean;
  bridge_tags: string[];
}

export interface TagNetworkResponse extends IndicatorNetworkResponse {
  tag_name: string;
}

export interface StatsCountItem {
  label: string;
  count: number;
}

export interface StatsRecentIndicator {
  id: number;
  normalized_value: string;
  type: IndicatorType;
  created_at: string;
  updated_at: string;
}

export interface StatsDailyCount {
  date: string;
  count: number;
}

export interface StatsResponse {
  total_indicators: number;
  total_tags: number;
  total_relations: number;
  daily_added: StatsDailyCount[];
  by_type: StatsCountItem[];
  top_tags: StatsCountItem[];
}

export interface AnalysisTagPair {
  source: string;
  target: string;
  count: number;
  source_count: number;
  target_count: number;
  lift: number;
}

export interface AnalysisHostMember {
  id: number;
  normalized_value: string;
  type: IndicatorType;
}

export interface AnalysisSharedHost {
  host: string;
  count: number;
  members: AnalysisHostMember[];
}

export interface AnalysisCorrelationResponse {
  total_indicators: number;
  tag_pairs: AnalysisTagPair[];
  shared_hosts: AnalysisSharedHost[];
}

export interface AnalysisDailyTypeCount {
  date: string;
  total: number;
  counts: Record<string, number>;
}

export interface AnalysisTagMomentum {
  tag: string;
  recent_count: number;
  previous_count: number;
  delta: number;
}

export interface AnalysisTrendsResponse {
  days: number;
  types: string[];
  daily: AnalysisDailyTypeCount[];
  tag_momentum: AnalysisTagMomentum[];
}

export interface ExternalLink {
  label: string;
  url: string;
}

export interface ExtractedIOC {
  raw_value: string;
  normalized_value: string;
  type: IndicatorType;
}

export interface RelatedIndicator {
  id: number;
  raw_value: string;
  normalized_value: string;
  type: IndicatorType;
  matched_on: string;
  relation_type: string;
  created_at: string;
  tag_names: string[];
}

export interface ParseResponse {
  raw_value: string;
  normalized_value: string;
  type: IndicatorType;
  extracted: Record<string, unknown>;
  extracted_iocs: ExtractedIOC[];
  related_indicators: RelatedIndicator[];
  recommended_actions: string[];
  external_links: ExternalLink[];
}

export interface Indicator {
  id: number;
  raw_value: string;
  normalized_value: string;
  type: IndicatorType;
  extracted: Record<string, unknown>;
  extracted_iocs: ExtractedIOC[];
  related_indicators: RelatedIndicator[];
  note: string;
  suspicious_score: number;
  confidence_score: number;
  priority_score: number;
  created_at: string;
  updated_at: string;
  tags: Tag[];
  recommended_actions: string[];
  external_links: ExternalLink[];
}

export interface IndicatorSummary {
  id: number;
  normalized_value: string;
  type: IndicatorType;
  note: string;
  created_at: string;
  updated_at: string;
  tags: Tag[];
}

export interface IndicatorEdit {
  id: number;
  raw_value: string;
  normalized_value: string;
  type: IndicatorType;
  note: string;
  suspicious_score: number;
  confidence_score: number;
  priority_score: number;
  created_at: string;
  updated_at: string;
  tags: Tag[];
}

export interface IndicatorListResponse {
  items: IndicatorSummary[];
  total: number;
}

export type IntakeBatch = Pick<Indicator, "id" | "normalized_value">[];

export interface CreateIndicatorPayload {
  raw_value: string;
  note: string;
  suspicious_score: number;
  confidence_score: number;
  priority_score: number;
  tags: string[];
  register_url_host?: boolean;
}

export interface UpdateIndicatorPayload {
  note: string;
  suspicious_score: number;
  confidence_score: number;
  priority_score: number;
  tags: string[];
}
