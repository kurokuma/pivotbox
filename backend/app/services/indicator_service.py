from __future__ import annotations

import json

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import Indicator, Tag
from app.schemas import IndicatorCreate, IndicatorEditRead, IndicatorRead, IndicatorSummaryRead, IndicatorUpdate, ParseResponse
from app.services.action_builder import build_recommended_actions
from app.services.classifier import ClassifiedIndicator, classify_indicator
from app.services.link_builder import build_links
from app.services.relationship_builder import extract_iocs_from_text, find_related_indicators
from app.services.tag_service import add_indicator_tags, get_or_create_tags


def parse_value(raw_value: str, db: Session | None = None) -> ParseResponse:
    classified = classify_indicator(raw_value)
    extracted_iocs = extract_iocs_from_text(raw_value, classified.normalized_value)
    return ParseResponse(
        raw_value=classified.raw_value,
        normalized_value=classified.normalized_value,
        type=classified.type,
        extracted=classified.extracted,
        extracted_iocs=extracted_iocs,
        related_indicators=find_related_indicators(db, classified.normalized_value, extracted_iocs),
        recommended_actions=build_recommended_actions(classified.type),
        external_links=build_links(classified.type, classified.normalized_value, classified.extracted),
    )


def create_indicator(db: Session, payload: IndicatorCreate) -> IndicatorRead:
    classified = classify_indicator(payload.raw_value)
    indicator = _store_indicator(db, payload, classified)
    if payload.register_url_host and classified.type == "url":
        host = classify_indicator(str(classified.extracted["host"]))
        if host.type in {"ipv4", "domain"}:
            _store_indicator(db, IndicatorCreate(raw_value=host.raw_value, tags=payload.tags), host)
    db.commit()
    return serialize_indicator(indicator, db)


def _store_indicator(db: Session, payload: IndicatorCreate, classified: ClassifiedIndicator) -> Indicator:
    existing = db.scalar(
        select(Indicator).where(
            Indicator.normalized_value == classified.normalized_value,
            Indicator.type == classified.type,
        )
    )
    if existing is not None:
        add_indicator_tags(db, existing, payload.tags)
        return existing

    indicator = Indicator(
        raw_value=payload.raw_value,
        normalized_value=classified.normalized_value,
        type=classified.type,
        extracted_json=json.dumps(classified.extracted),
        note=payload.note,
        suspicious_score=payload.suspicious_score,
        confidence_score=payload.confidence_score,
        priority_score=payload.priority_score,
    )
    indicator.tags = get_or_create_tags(db, payload.tags)
    db.add(indicator)
    return indicator


def update_indicator(db: Session, indicator: Indicator, payload: IndicatorUpdate) -> IndicatorRead:
    indicator.note = payload.note
    indicator.suspicious_score = payload.suspicious_score
    indicator.confidence_score = payload.confidence_score
    indicator.priority_score = payload.priority_score
    indicator.tags = get_or_create_tags(db, payload.tags)
    db.add(indicator)
    db.commit()
    db.refresh(indicator)
    return serialize_indicator(indicator, db)


def list_indicators(
    db: Session,
    query: str | None,
    indicator_type: str | None,
    tag: str | None,
    note_state: str | None,
    limit: int,
    offset: int,
) -> tuple[list[IndicatorSummaryRead], int]:
    stmt = select(Indicator).order_by(Indicator.created_at.desc())
    count_stmt = select(func.count(Indicator.id))
    note_is_empty = or_(Indicator.note.is_(None), func.trim(Indicator.note) == "")

    if query:
        search = f"%{query.strip()}%"
        stmt = stmt.where(
            or_(
                Indicator.raw_value.ilike(search),
                Indicator.normalized_value.ilike(search),
                Indicator.note.ilike(search),
            )
        )
        count_stmt = count_stmt.where(
            or_(
                Indicator.raw_value.ilike(search),
                Indicator.normalized_value.ilike(search),
                Indicator.note.ilike(search),
            )
        )

    if indicator_type:
        stmt = stmt.where(Indicator.type == indicator_type)
        count_stmt = count_stmt.where(Indicator.type == indicator_type)

    if tag:
        stmt = stmt.join(Indicator.tags).where(Tag.name == tag.lower())
        count_stmt = count_stmt.join(Indicator.tags).where(Tag.name == tag.lower())

    if note_state == "empty":
        stmt = stmt.where(note_is_empty)
        count_stmt = count_stmt.where(note_is_empty)
    elif note_state == "filled":
        stmt = stmt.where(~note_is_empty)
        count_stmt = count_stmt.where(~note_is_empty)

    total = db.scalar(count_stmt) or 0
    indicators = db.scalars(stmt.offset(offset).limit(limit)).unique().all()
    return [serialize_indicator_summary(indicator) for indicator in indicators], total


def serialize_indicator_summary(indicator: Indicator) -> IndicatorSummaryRead:
    return IndicatorSummaryRead(
        id=indicator.id,
        normalized_value=indicator.normalized_value,
        type=indicator.type,
        note=indicator.note,
        created_at=indicator.created_at,
        updated_at=indicator.updated_at,
        tags=indicator.tags,
    )


def serialize_indicator_edit(indicator: Indicator) -> IndicatorEditRead:
    return IndicatorEditRead(
        id=indicator.id,
        raw_value=indicator.raw_value,
        normalized_value=indicator.normalized_value,
        type=indicator.type,
        note=indicator.note,
        suspicious_score=indicator.suspicious_score,
        confidence_score=indicator.confidence_score,
        priority_score=indicator.priority_score,
        created_at=indicator.created_at,
        updated_at=indicator.updated_at,
        tags=indicator.tags,
    )


def serialize_indicator(indicator: Indicator, db: Session) -> IndicatorRead:
    extracted = json.loads(indicator.extracted_json)
    extracted_iocs = extract_iocs_from_text(indicator.raw_value, indicator.normalized_value)
    return IndicatorRead(
        id=indicator.id,
        raw_value=indicator.raw_value,
        normalized_value=indicator.normalized_value,
        type=indicator.type,
        extracted=extracted,
        extracted_iocs=extracted_iocs,
        related_indicators=find_related_indicators(
            db=db,
            primary_normalized=indicator.normalized_value,
            extracted_iocs=extracted_iocs,
            current_indicator_id=indicator.id,
        ),
        note=indicator.note,
        suspicious_score=indicator.suspicious_score,
        confidence_score=indicator.confidence_score,
        priority_score=indicator.priority_score,
        created_at=indicator.created_at,
        updated_at=indicator.updated_at,
        tags=indicator.tags,
        recommended_actions=build_recommended_actions(indicator.type),
        external_links=build_links(indicator.type, indicator.normalized_value, extracted),
    )
