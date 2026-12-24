from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, exists, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Tag, indicator_tags
from app.schemas import TagCleanupResponse, TagCreate, TagNetworkResponse, TagRead
from app.services.tag_service import build_tag_network, normalize_tag_name

router = APIRouter(prefix="/api/tags", tags=["tags"])


@router.get("", response_model=list[TagRead])
def get_tags(db: Session = Depends(get_db)) -> list[TagRead]:
    stmt = (
        select(
            Tag.id,
            Tag.name,
            func.count(indicator_tags.c.indicator_id).label("usage_count"),
        )
        .outerjoin(indicator_tags, indicator_tags.c.tag_id == Tag.id)
        .group_by(Tag.id, Tag.name)
        .order_by(func.count(indicator_tags.c.indicator_id).desc(), Tag.name.asc())
    )
    rows = db.execute(stmt).all()
    return [TagRead(id=row.id, name=row.name, usage_count=row.usage_count) for row in rows]


@router.get("/network", response_model=TagNetworkResponse)
def get_tag_network(
    tag: str = Query(min_length=1, max_length=64),
    depth: int = Query(default=0, ge=0, le=3),
    via_tags: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> TagNetworkResponse:
    normalized_tag_name = normalize_tag_name(tag)
    existing = db.scalar(select(Tag).where(Tag.name == normalized_tag_name))
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tag not found")
    return build_tag_network(db, normalized_tag_name, depth, via_tags)


@router.post("", response_model=TagRead, status_code=status.HTTP_201_CREATED)
def create_tag(payload: TagCreate, db: Session = Depends(get_db)) -> Tag:
    name = normalize_tag_name(payload.name)
    existing = db.scalar(select(Tag).where(Tag.name == name))
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tag already exists")

    tag = Tag(name=name)
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return tag


@router.delete("/unused", response_model=TagCleanupResponse)
def delete_unused_tags(db: Session = Depends(get_db)) -> TagCleanupResponse:
    stmt = delete(Tag).where(
        ~exists(select(indicator_tags.c.tag_id).where(indicator_tags.c.tag_id == Tag.id))
    )
    result = db.execute(stmt)
    db.commit()
    return TagCleanupResponse(deleted_count=result.rowcount or 0)
