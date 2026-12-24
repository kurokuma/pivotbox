from __future__ import annotations

import json
import re

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Indicator, IndicatorRelation, Tag, indicator_tags
from app.schemas import ExtractedIOC, RelatedIndicator
from app.services.classifier import classify_indicator, refang_indicator
from app.services.tag_service import add_indicator_tags

TOKEN_SPLIT_RE = re.compile(r"[\s<>\(\)\[\]\{\}\"']+")
HASH_CANDIDATE_RE = re.compile(r"\b[a-fA-F0-9]{32}\b|\b[a-fA-F0-9]{40}\b|\b[a-fA-F0-9]{64}\b")
EDGE_PUNCTUATION = ".,;!?:'\"`()[]{}<>"


def extract_iocs_from_text(raw_value: str, primary_normalized: str) -> list[ExtractedIOC]:
    candidates: list[ExtractedIOC] = []
    seen: set[str] = set()
    refanged_raw_value = refang_indicator(raw_value)
    primary_classified = classify_indicator(refanged_raw_value)

    if primary_classified.type != "unknown":
        candidates.extend(
            _derive_secondary_iocs(
                primary_classified.normalized_value,
                primary_classified.type,
                primary_classified.extracted,
                seen,
            )
        )

    for chunk in TOKEN_SPLIT_RE.split(refanged_raw_value):
        token = chunk.strip().strip(EDGE_PUNCTUATION)
        if not token:
            continue
        _append_candidate(token, primary_normalized, candidates, seen)

    for matched_hash in HASH_CANDIDATE_RE.findall(refanged_raw_value):
        _append_candidate(matched_hash, primary_normalized, candidates, seen)

    return candidates


def find_related_indicators(
    db: Session | None, primary_normalized: str, extracted_iocs: list[ExtractedIOC], current_indicator_id: int | None = None
) -> list[RelatedIndicator]:
    if db is None:
        return []

    match_values = [primary_normalized, *[ioc.normalized_value for ioc in extracted_iocs]]
    if not match_values:
        return []

    stmt = select(Indicator).where(Indicator.normalized_value.in_(match_values)).order_by(Indicator.created_at.desc())
    if current_indicator_id is not None:
        stmt = stmt.where(Indicator.id != current_indicator_id)

    matched = db.scalars(stmt).unique().all()
    relation_by_value = {primary_normalized: "primary"}
    relation_by_value.update({ioc.normalized_value: "embedded" for ioc in extracted_iocs})
    related_by_id: dict[int, RelatedIndicator] = {
        item.id: RelatedIndicator(
            id=item.id,
            raw_value=item.raw_value,
            normalized_value=item.normalized_value,
            type=item.type,
            matched_on=relation_by_value.get(item.normalized_value, "embedded"),
            relation_type="derived",
            created_at=item.created_at,
        )
        for item in matched
    }

    if current_indicator_id is None:
        return list(related_by_id.values())

    relation_stmt = select(IndicatorRelation).where(
        or_(
            IndicatorRelation.source_indicator_id == current_indicator_id,
            IndicatorRelation.target_indicator_id == current_indicator_id,
        )
    )
    manual_relations = db.scalars(relation_stmt).all()
    related_ids = {
        relation.target_indicator_id if relation.source_indicator_id == current_indicator_id else relation.source_indicator_id
        for relation in manual_relations
        if (
            relation.target_indicator_id if relation.source_indicator_id == current_indicator_id else relation.source_indicator_id
        ) != current_indicator_id
    }
    related_indicators = {}
    if related_ids:
        related_indicators = {
            item.id: item
            for item in db.scalars(select(Indicator).where(Indicator.id.in_(related_ids))).unique().all()
        }
    for relation in manual_relations:
        related_id = (
            relation.target_indicator_id
            if relation.source_indicator_id == current_indicator_id
            else relation.source_indicator_id
        )
        if related_id == current_indicator_id:
            continue
        related_indicator = related_indicators.get(related_id)
        if related_indicator is None:
            continue
        related_by_id[related_indicator.id] = RelatedIndicator(
            id=related_indicator.id,
            raw_value=related_indicator.raw_value,
            normalized_value=related_indicator.normalized_value,
            type=related_indicator.type,
            matched_on="manual",
            relation_type=relation.relation_type,
            created_at=related_indicator.created_at,
        )

    for reverse_related in _find_reverse_derived_indicators(db, current_indicator_id, primary_normalized):
        related_by_id.setdefault(reverse_related.id, reverse_related)

    if related_by_id:
        tags = db.execute(
            select(indicator_tags.c.indicator_id, Tag.name)
            .join(Tag, Tag.id == indicator_tags.c.tag_id)
            .where(indicator_tags.c.indicator_id.in_(related_by_id))
            .order_by(Tag.name)
        )
        for indicator_id, tag_name in tags:
            related_by_id[indicator_id].tag_names.append(tag_name)

    return list(related_by_id.values())


def _find_reverse_derived_indicators(
    db: Session, current_indicator_id: int, primary_normalized: str
) -> list[RelatedIndicator]:
    reverse_related: list[RelatedIndicator] = []
    rows = db.execute(
        select(
            Indicator.id,
            Indicator.raw_value,
            Indicator.normalized_value,
            Indicator.type,
            Indicator.created_at,
        ).where(Indicator.id != current_indicator_id)
    ).all()

    for row in rows:
        extracted_iocs = extract_iocs_from_text(row.raw_value, row.normalized_value)
        if not any(ioc.normalized_value == primary_normalized for ioc in extracted_iocs):
            continue
        reverse_related.append(
            RelatedIndicator(
                id=row.id,
                raw_value=row.raw_value,
                normalized_value=row.normalized_value,
                type=row.type,
                matched_on="embedded",
                relation_type="derived",
                created_at=row.created_at,
            )
        )

    return reverse_related


def create_manual_relation(
    db: Session, source_indicator: Indicator, raw_value: str, tags: list[str]
) -> Indicator:
    classified = classify_indicator(raw_value)
    target_indicator = db.scalar(
        select(Indicator).where(
            Indicator.normalized_value == classified.normalized_value,
            Indicator.type == classified.type,
        )
    )
    if target_indicator is not None and target_indicator.id == source_indicator.id:
        return target_indicator

    target_tags = [tag.name for tag in source_indicator.tags] + tags
    if target_indicator is None:
        target_indicator = Indicator(
            raw_value=raw_value,
            normalized_value=classified.normalized_value,
            type=classified.type,
            extracted_json=json.dumps(classified.extracted),
            note="",
            suspicious_score=0,
            confidence_score=0,
            priority_score=0,
        )
        db.add(target_indicator)
    add_indicator_tags(db, target_indicator, target_tags)
    db.flush()

    source_id, target_id = sorted((source_indicator.id, target_indicator.id))

    existing = db.scalar(
        select(IndicatorRelation).where(
            IndicatorRelation.source_indicator_id == source_id,
            IndicatorRelation.target_indicator_id == target_id,
        )
    )
    if existing is None:
        relation = IndicatorRelation(
            source_indicator_id=source_id,
            target_indicator_id=target_id,
            relation_type="manual",
        )
        db.add(relation)
    db.commit()
    db.refresh(target_indicator)
    return target_indicator


def delete_manual_relation(db: Session, source_indicator_id: int, target_indicator_id: int) -> None:
    source_id, target_id = sorted((source_indicator_id, target_indicator_id))
    relation = db.scalar(
        select(IndicatorRelation).where(
            IndicatorRelation.source_indicator_id == source_id,
            IndicatorRelation.target_indicator_id == target_id,
        )
    )
    if relation is None:
        return
    db.delete(relation)
    db.commit()


def create_manual_relations_by_tag(db: Session, source_indicator: Indicator, tag_name: str) -> None:
    normalized_tag = tag_name.strip().lower()
    if not normalized_tag:
        return

    tag = db.scalar(select(Tag).where(Tag.name == normalized_tag))
    if tag is None:
        return

    indicators = (
        db.scalars(select(Indicator).join(Indicator.tags).where(Tag.name == normalized_tag))
        .unique()
        .all()
    )

    for target_indicator in indicators:
        if target_indicator.id == source_indicator.id:
            continue

        source_id, target_id = sorted((source_indicator.id, target_indicator.id))
        existing = db.scalar(
            select(IndicatorRelation).where(
                IndicatorRelation.source_indicator_id == source_id,
                IndicatorRelation.target_indicator_id == target_id,
            )
        )
        if existing is not None:
            continue

        db.add(
            IndicatorRelation(
                source_indicator_id=source_id,
                target_indicator_id=target_id,
                relation_type=f"tag:{normalized_tag}",
            )
        )

    db.commit()


def _derive_secondary_iocs(
    normalized_value: str, indicator_type: str, extracted: dict[str, object], seen: set[str]
) -> list[ExtractedIOC]:
    derived: list[ExtractedIOC] = []

    if indicator_type == "url":
        host = str(extracted.get("host", "")).strip().lower()
        if host:
            host_classified = classify_indicator(host)
            if host_classified.type != "unknown":
                key = f"{host_classified.type}:{host_classified.normalized_value}"
                if key not in seen and host_classified.normalized_value != normalized_value:
                    seen.add(key)
                    derived.append(
                        ExtractedIOC(
                            raw_value=host,
                            normalized_value=host_classified.normalized_value,
                            type=host_classified.type,
                        )
                    )

    if indicator_type == "email":
        domain = str(extracted.get("domain", "")).strip().lower()
        if domain:
            key = f"domain:{domain}"
            if key not in seen:
                seen.add(key)
                derived.append(ExtractedIOC(raw_value=domain, normalized_value=domain, type="domain"))

    return derived


def _append_candidate(
    token: str, primary_normalized: str, candidates: list[ExtractedIOC], seen: set[str]
) -> None:
    classified = classify_indicator(token)
    if classified.type == "unknown":
        return
    if classified.normalized_value == primary_normalized:
        return

    key = f"{classified.type}:{classified.normalized_value}"
    if key in seen:
        return
    seen.add(key)
    candidates.append(
        ExtractedIOC(
            raw_value=token,
            normalized_value=classified.normalized_value,
            type=classified.type,
        )
    )
    candidates.extend(_derive_secondary_iocs(classified.normalized_value, classified.type, classified.extracted, seen))
