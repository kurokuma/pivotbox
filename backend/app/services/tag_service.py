from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Indicator, Tag
from app.schemas import MAX_TAG_COUNT, TagNetworkResponse


def normalize_tag_name(name: str) -> str:
    return name.strip().lower()


def get_or_create_tags(db: Session, tag_names: list[str]) -> list[Tag]:
    cleaned = list(dict.fromkeys(filter(None, map(normalize_tag_name, tag_names))))
    if not cleaned:
        return []

    existing = db.scalars(select(Tag).where(Tag.name.in_(cleaned))).all()
    existing_by_name = {tag.name: tag for tag in existing}

    for name in cleaned:
        if name in existing_by_name:
            continue
        tag = Tag(name=name)
        db.add(tag)
        db.flush()
        existing_by_name[name] = tag

    return [existing_by_name[name] for name in cleaned]


def add_indicator_tags(db: Session, indicator: Indicator, tag_names: list[str]) -> None:
    existing = {tag.name for tag in indicator.tags}
    merged = existing.union(filter(None, map(normalize_tag_name, tag_names)))
    if len(merged) > max(len(existing), MAX_TAG_COUNT):
        raise HTTPException(status_code=422, detail=f"An indicator can have at most {MAX_TAG_COUNT} tags.")
    if merged != existing:
        indicator.tags = get_or_create_tags(db, sorted(merged))


def build_tag_network(db: Session, tag_name: str, depth: int = 0, via_tags: bool = False) -> TagNetworkResponse:
    from app.services.network_service import build_network

    normalized_tag_name = normalize_tag_name(tag_name)
    tagged_ids = db.scalars(select(Indicator.id).join(Indicator.tags).where(Tag.name == normalized_tag_name)).all()
    network = build_network(db, list(tagged_ids), depth=depth, via_tags=via_tags)
    return TagNetworkResponse(
        tag_name=normalized_tag_name,
        nodes=network.nodes,
        edges=network.edges,
        truncated=network.truncated,
        # Every starting indicator carries this tag, so it separates nothing.
        bridge_tags=[name for name in network.bridge_tags if name != normalized_tag_name],
    )
