from __future__ import annotations

import json
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Indicator, Tag, indicator_tags
from app.schemas import (
    AnalysisCorrelationResponse,
    AnalysisDailyTypeCount,
    AnalysisHostMember,
    AnalysisSharedHost,
    AnalysisTagMomentum,
    AnalysisTagPair,
    AnalysisTrendsResponse,
)

# Hosts shared by this many indicators or fewer are noise for cluster hunting.
MIN_SHARED_HOST_MEMBERS = 2


def build_correlation(db: Session, *, limit: int, min_count: int) -> AnalysisCorrelationResponse:
    total_indicators = db.scalar(select(func.count(Indicator.id))) or 0

    usage_by_tag = {
        row.name: row.usage_count
        for row in db.execute(
            select(Tag.name, func.count(indicator_tags.c.indicator_id).label("usage_count"))
            .outerjoin(indicator_tags, indicator_tags.c.tag_id == Tag.id)
            .group_by(Tag.id, Tag.name)
        ).all()
    }

    left = indicator_tags.alias("left_tags")
    right = indicator_tags.alias("right_tags")
    source_tag = Tag.__table__.alias("source_tag")
    target_tag = Tag.__table__.alias("target_tag")

    # Self-join the link table to count every pair of tags sharing an indicator.
    # `left.tag_id < right.tag_id` keeps one row per unordered pair.
    pair_rows = db.execute(
        select(
            source_tag.c.name.label("source"),
            target_tag.c.name.label("target"),
            func.count().label("count"),
        )
        .select_from(left)
        .join(right, left.c.indicator_id == right.c.indicator_id)
        .join(source_tag, source_tag.c.id == left.c.tag_id)
        .join(target_tag, target_tag.c.id == right.c.tag_id)
        .where(left.c.tag_id < right.c.tag_id)
        .group_by(left.c.tag_id, right.c.tag_id)
        .having(func.count() >= min_count)
        .order_by(func.count().desc(), source_tag.c.name.asc())
        .limit(limit)
    ).all()

    tag_pairs = []
    for row in pair_rows:
        source_count = usage_by_tag.get(row.source, 0)
        target_count = usage_by_tag.get(row.target, 0)
        tag_pairs.append(
            AnalysisTagPair(
                source=row.source,
                target=row.target,
                count=row.count,
                source_count=source_count,
                target_count=target_count,
                lift=_lift(row.count, source_count, target_count, total_indicators),
            )
        )

    return AnalysisCorrelationResponse(
        total_indicators=total_indicators,
        tag_pairs=tag_pairs,
        shared_hosts=_build_shared_hosts(db, limit=limit),
    )


def build_trends(db: Session, *, days: int) -> AnalysisTrendsResponse:
    today = date.today()
    window_start = today - timedelta(days=days - 1)

    daily_rows = db.execute(
        select(
            func.date(Indicator.created_at).label("created_date"),
            Indicator.type,
            func.count(Indicator.id).label("count"),
        )
        .where(Indicator.created_at >= window_start)
        .group_by(func.date(Indicator.created_at), Indicator.type)
    ).all()

    counts_by_day: dict[date, dict[str, int]] = defaultdict(dict)
    seen_types: set[str] = set()
    for row in daily_rows:
        created_date = date.fromisoformat(row.created_date)
        if created_date < window_start or created_date > today:
            continue
        counts_by_day[created_date][row.type] = row.count
        seen_types.add(row.type)

    daily = []
    for offset in range(days - 1, -1, -1):
        day = today - timedelta(days=offset)
        counts = counts_by_day.get(day, {})
        daily.append(
            AnalysisDailyTypeCount(date=day.isoformat(), total=sum(counts.values()), counts=counts)
        )

    # Order types by overall volume so the chart stacks the big ones first.
    totals_by_type: dict[str, int] = defaultdict(int)
    for counts in counts_by_day.values():
        for type_name, count in counts.items():
            totals_by_type[type_name] += count
    types = sorted(seen_types, key=lambda name: (-totals_by_type[name], name))

    return AnalysisTrendsResponse(
        days=days,
        types=types,
        daily=daily,
        tag_momentum=_build_tag_momentum(db, today=today, days=days),
    )


def _build_tag_momentum(db: Session, *, today: date, days: int) -> list[AnalysisTagMomentum]:
    recent_start = today - timedelta(days=days - 1)
    previous_start = recent_start - timedelta(days=days)

    def counts_between(start: date, end: date) -> dict[str, int]:
        rows = db.execute(
            select(Tag.name, func.count(indicator_tags.c.indicator_id).label("count"))
            .select_from(Tag)
            .join(indicator_tags, indicator_tags.c.tag_id == Tag.id)
            .join(Indicator, Indicator.id == indicator_tags.c.indicator_id)
            .where(Indicator.created_at >= start, Indicator.created_at < end)
            .group_by(Tag.id, Tag.name)
        ).all()
        return {row.name: row.count for row in rows}

    recent = counts_between(recent_start, today + timedelta(days=1))
    previous = counts_between(previous_start, recent_start)

    momentum = [
        AnalysisTagMomentum(
            tag=tag,
            recent_count=recent.get(tag, 0),
            previous_count=previous.get(tag, 0),
            delta=recent.get(tag, 0) - previous.get(tag, 0),
        )
        for tag in set(recent) | set(previous)
    ]
    # Biggest movers first, in either direction.
    momentum.sort(key=lambda item: (-abs(item.delta), -item.recent_count, item.tag))
    return momentum[:20]


def _build_shared_hosts(db: Session, *, limit: int) -> list[AnalysisSharedHost]:
    rows = db.execute(
        select(Indicator.id, Indicator.normalized_value, Indicator.type, Indicator.extracted_json).where(
            Indicator.type.in_(["url", "domain"])
        )
    ).all()

    members_by_host: dict[str, list[AnalysisHostMember]] = defaultdict(list)
    for row in rows:
        host = _host_of(row.type, row.normalized_value, row.extracted_json)
        if not host:
            continue
        members_by_host[host].append(
            AnalysisHostMember(id=row.id, normalized_value=row.normalized_value, type=row.type)
        )

    shared = [
        AnalysisSharedHost(host=host, count=len(members), members=sorted(members, key=lambda m: m.id))
        for host, members in members_by_host.items()
        if len(members) >= MIN_SHARED_HOST_MEMBERS
    ]
    shared.sort(key=lambda item: (-item.count, item.host))
    return shared[:limit]


def _host_of(indicator_type: str, normalized_value: str, extracted_json: str) -> str:
    if indicator_type == "domain":
        return normalized_value.strip().lower()

    try:
        extracted = json.loads(extracted_json or "{}")
    except json.JSONDecodeError:
        return ""

    host = extracted.get("host") if isinstance(extracted, dict) else None
    return host.strip().lower() if isinstance(host, str) else ""


def _lift(pair_count: int, source_count: int, target_count: int, total: int) -> float:
    if total <= 0 or source_count <= 0 or target_count <= 0:
        return 0.0
    return round((pair_count * total) / (source_count * target_count), 2)
