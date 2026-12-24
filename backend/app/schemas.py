from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator

MAX_RAW_VALUE_LENGTH = 10_000
MAX_NOTE_LENGTH = 20_000
MAX_TAG_COUNT = 50
MAX_TAG_NAME_LENGTH = 64

IndicatorType = Literal[
    "ipv4",
    "ipv6",
    "domain",
    "url",
    "hash_md5",
    "hash_sha1",
    "hash_sha256",
    "email",
    "x_account",
    "package_candidate",
    "unknown",
]


class ParseRequest(BaseModel):
    value: str = Field(min_length=1, max_length=MAX_RAW_VALUE_LENGTH)


class PageTitleResponse(BaseModel):
    # The title as a tag name; null when the page has none.
    tag: str | None


class ExternalLink(BaseModel):
    label: str
    url: str

    @field_validator("url")
    @classmethod
    def validate_url_scheme(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"}:
            raise ValueError("external link URL must use http or https")
        return value


class ExtractedIOC(BaseModel):
    raw_value: str
    normalized_value: str
    type: IndicatorType


class RelatedIndicator(BaseModel):
    id: int
    raw_value: str
    normalized_value: str
    type: IndicatorType
    matched_on: str
    relation_type: str
    created_at: datetime
    tag_names: list[str] = Field(default_factory=list)


class ParseResponse(BaseModel):
    raw_value: str
    normalized_value: str
    type: IndicatorType
    extracted: dict[str, Any]
    extracted_iocs: list[ExtractedIOC]
    related_indicators: list[RelatedIndicator]
    recommended_actions: list[str]
    external_links: list[ExternalLink]


class TagRead(BaseModel):
    id: int
    name: str
    usage_count: int = 0

    model_config = {"from_attributes": True}


class TagCreate(BaseModel):
    name: str = Field(min_length=1, max_length=MAX_TAG_NAME_LENGTH)


class TagCleanupResponse(BaseModel):
    deleted_count: int


class NetworkNode(BaseModel):
    id: int
    normalized_value: str
    type: IndicatorType
    note: str
    created_at: datetime
    updated_at: datetime
    tags: list[TagRead]
    # Steps from the starting indicators, which are 0.
    depth: int = 0


class NetworkEdge(BaseModel):
    source_id: int
    target_id: int
    relation_types: list[str]


class IndicatorNetworkResponse(BaseModel):
    nodes: list[NetworkNode]
    edges: list[NetworkEdge]
    # True when the node limit cut the expansion short.
    truncated: bool = False
    # Tags followed from one indicator to another; empty unless requested.
    bridge_tags: list[str] = Field(default_factory=list)


class TagNetworkResponse(IndicatorNetworkResponse):
    tag_name: str


class StatsCountItem(BaseModel):
    label: str
    count: int


class StatsRecentIndicator(BaseModel):
    id: int
    normalized_value: str
    type: IndicatorType
    created_at: datetime
    updated_at: datetime


class StatsDailyCount(BaseModel):
    date: str
    count: int


class StatsResponse(BaseModel):
    total_indicators: int
    total_tags: int
    total_relations: int
    daily_added: list[StatsDailyCount]
    by_type: list[StatsCountItem]
    top_tags: list[StatsCountItem]


class AnalysisTagPair(BaseModel):
    source: str
    target: str
    count: int
    source_count: int
    target_count: int
    # How much more often the two tags co-occur than chance would predict.
    # 1.0 means independent; higher means the pair travels together.
    lift: float


class AnalysisHostMember(BaseModel):
    id: int
    normalized_value: str
    type: IndicatorType


class AnalysisSharedHost(BaseModel):
    host: str
    count: int
    members: list[AnalysisHostMember]


class AnalysisCorrelationResponse(BaseModel):
    total_indicators: int
    tag_pairs: list[AnalysisTagPair]
    shared_hosts: list[AnalysisSharedHost]


class AnalysisDailyTypeCount(BaseModel):
    date: str
    total: int
    counts: dict[str, int]


class AnalysisTagMomentum(BaseModel):
    tag: str
    recent_count: int
    previous_count: int
    delta: int


class AnalysisTrendsResponse(BaseModel):
    days: int
    types: list[str]
    daily: list[AnalysisDailyTypeCount]
    tag_momentum: list[AnalysisTagMomentum]


class RssFeedItem(BaseModel):
    id: int
    type: IndicatorType
    normalized_value: str
    note: str
    created_at: datetime
    updated_at: datetime
    tags: list[str]
    path: str


class RssFeedResponse(BaseModel):
    title: str
    generated_at: datetime
    total_items: int
    items: list[RssFeedItem]


class IndicatorBase(BaseModel):
    raw_value: str = Field(min_length=1, max_length=MAX_RAW_VALUE_LENGTH)
    note: str = Field(default="", max_length=MAX_NOTE_LENGTH)
    suspicious_score: int = Field(0, ge=0, le=3)
    confidence_score: int = Field(0, ge=0, le=3)
    priority_score: int = Field(0, ge=0, le=3)
    tags: list[str] = Field(default_factory=list)

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, value: list[str]) -> list[str]:
        if len(value) > MAX_TAG_COUNT:
            raise ValueError(f"too many tags; maximum is {MAX_TAG_COUNT}")
        for tag in value:
            if len(tag.strip()) > MAX_TAG_NAME_LENGTH:
                raise ValueError(f"tag length must be at most {MAX_TAG_NAME_LENGTH}")
        return value


class IndicatorCreate(IndicatorBase):
    register_url_host: bool = False


class IndicatorUpdate(BaseModel):
    note: str = Field(default="", max_length=MAX_NOTE_LENGTH)
    suspicious_score: int = Field(0, ge=0, le=3)
    confidence_score: int = Field(0, ge=0, le=3)
    priority_score: int = Field(0, ge=0, le=3)
    tags: list[str] = Field(default_factory=list)

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, value: list[str]) -> list[str]:
        if len(value) > MAX_TAG_COUNT:
            raise ValueError(f"too many tags; maximum is {MAX_TAG_COUNT}")
        for tag in value:
            if len(tag.strip()) > MAX_TAG_NAME_LENGTH:
                raise ValueError(f"tag length must be at most {MAX_TAG_NAME_LENGTH}")
        return value


class IndicatorRelationCreate(BaseModel):
    raw_value: str = Field(min_length=1, max_length=MAX_RAW_VALUE_LENGTH)
    tags: list[str] = Field(default_factory=list)

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, value: list[str]) -> list[str]:
        return IndicatorBase.validate_tags(value)


class IndicatorRelationByTagCreate(BaseModel):
    tag_name: str = Field(min_length=1, max_length=MAX_TAG_NAME_LENGTH)


class IndicatorRead(BaseModel):
    id: int
    raw_value: str
    normalized_value: str
    type: IndicatorType
    extracted: dict[str, Any]
    extracted_iocs: list[ExtractedIOC]
    related_indicators: list[RelatedIndicator]
    note: str
    suspicious_score: int
    confidence_score: int
    priority_score: int
    created_at: datetime
    updated_at: datetime
    tags: list[TagRead]
    recommended_actions: list[str]
    external_links: list[ExternalLink]


class IndicatorSummaryRead(BaseModel):
    id: int
    normalized_value: str
    type: IndicatorType
    note: str
    created_at: datetime
    updated_at: datetime
    tags: list[TagRead]


class IndicatorEditRead(BaseModel):
    id: int
    raw_value: str
    normalized_value: str
    type: IndicatorType
    note: str
    suspicious_score: int
    confidence_score: int
    priority_score: int
    created_at: datetime
    updated_at: datetime
    tags: list[TagRead]


class IndicatorListResponse(BaseModel):
    items: list[IndicatorSummaryRead]
    total: int
