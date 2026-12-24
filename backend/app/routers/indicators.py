from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Indicator
from app.schemas import (
    IndicatorCreate,
    IndicatorEditRead,
    IndicatorListResponse,
    IndicatorNetworkResponse,
    IndicatorRead,
    IndicatorRelationByTagCreate,
    IndicatorRelationCreate,
    IndicatorUpdate,
)
from app.services.indicator_service import (
    create_indicator,
    list_indicators,
    serialize_indicator,
    serialize_indicator_edit,
    update_indicator,
)
from app.services.network_service import build_network
from app.services.relationship_builder import create_manual_relation, create_manual_relations_by_tag, delete_manual_relation

router = APIRouter(prefix="/api/indicators", tags=["indicators"])


@router.get("", response_model=IndicatorListResponse)
def get_indicators(
    q: str | None = Query(default=None, max_length=512),
    type: str | None = Query(default=None, max_length=64),
    tag: str | None = Query(default=None, max_length=64),
    note: str | None = Query(default=None, pattern="^(empty|filled)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> IndicatorListResponse:
    items, total = list_indicators(db, q, type, tag, note, limit, offset)
    return IndicatorListResponse(items=items, total=total)


@router.post("", response_model=IndicatorRead, status_code=status.HTTP_201_CREATED)
def post_indicator(payload: IndicatorCreate, db: Session = Depends(get_db)) -> IndicatorRead:
    return create_indicator(db, payload)


@router.get("/{indicator_id}", response_model=IndicatorRead)
def get_indicator(indicator_id: int, db: Session = Depends(get_db)) -> IndicatorRead:
    indicator = db.scalar(select(Indicator).where(Indicator.id == indicator_id))
    if indicator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    return serialize_indicator(indicator, db)


@router.get("/{indicator_id}/edit", response_model=IndicatorEditRead)
def get_indicator_for_edit(indicator_id: int, db: Session = Depends(get_db)) -> IndicatorEditRead:
    indicator = db.scalar(select(Indicator).where(Indicator.id == indicator_id))
    if indicator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    return serialize_indicator_edit(indicator)


@router.get("/{indicator_id}/network", response_model=IndicatorNetworkResponse)
def get_indicator_network(
    indicator_id: int,
    depth: int = Query(default=2, ge=1, le=3),
    via_tags: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> IndicatorNetworkResponse:
    if db.scalar(select(Indicator.id).where(Indicator.id == indicator_id)) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    return build_network(db, [indicator_id], depth=depth, via_tags=via_tags)


@router.put("/{indicator_id}", response_model=IndicatorRead)
def put_indicator(indicator_id: int, payload: IndicatorUpdate, db: Session = Depends(get_db)) -> IndicatorRead:
    indicator = db.scalar(select(Indicator).where(Indicator.id == indicator_id))
    if indicator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    return update_indicator(db, indicator, payload)


@router.delete("/{indicator_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_indicator(indicator_id: int, db: Session = Depends(get_db)) -> Response:
    indicator = db.scalar(select(Indicator).where(Indicator.id == indicator_id))
    if indicator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    db.delete(indicator)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{indicator_id}/relations", response_model=IndicatorRead)
def post_indicator_relation(
    indicator_id: int, payload: IndicatorRelationCreate, db: Session = Depends(get_db)
) -> IndicatorRead:
    indicator = db.scalar(select(Indicator).where(Indicator.id == indicator_id))
    if indicator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    create_manual_relation(db, indicator, payload.raw_value, payload.tags)
    db.refresh(indicator)
    return serialize_indicator(indicator, db)


@router.delete("/{indicator_id}/relations/{related_indicator_id:int}", response_model=IndicatorRead)
def delete_indicator_relation(
    indicator_id: int, related_indicator_id: int, db: Session = Depends(get_db)
) -> IndicatorRead:
    indicator = db.scalar(select(Indicator).where(Indicator.id == indicator_id))
    if indicator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    delete_manual_relation(db, indicator_id, related_indicator_id)
    db.refresh(indicator)
    return serialize_indicator(indicator, db)


@router.post("/{indicator_id}/relations/by-tag", response_model=IndicatorRead)
def post_indicator_relations_by_tag(
    indicator_id: int, payload: IndicatorRelationByTagCreate, db: Session = Depends(get_db)
) -> IndicatorRead:
    indicator = db.scalar(select(Indicator).where(Indicator.id == indicator_id))
    if indicator is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Indicator not found")
    create_manual_relations_by_tag(db, indicator, payload.tag_name)
    db.refresh(indicator)
    return serialize_indicator(indicator, db)
