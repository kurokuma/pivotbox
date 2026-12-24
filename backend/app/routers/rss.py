from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Indicator
from app.schemas import RssFeedItem, RssFeedResponse

router = APIRouter(tags=["rss"])


@router.get("/rss", response_model=RssFeedResponse)
def get_rss_json(limit: int = Query(default=20, ge=1, le=100), db: Session = Depends(get_db)) -> RssFeedResponse:
    indicators = db.scalars(select(Indicator).order_by(Indicator.created_at.desc()).limit(limit)).unique().all()
    return RssFeedResponse(
        title="PivotBox RSS Feed",
        generated_at=datetime.now(timezone.utc),
        total_items=len(indicators),
        items=[
            RssFeedItem(
                id=indicator.id,
                type=indicator.type,
                normalized_value=indicator.normalized_value,
                note=indicator.note,
                created_at=indicator.created_at,
                updated_at=indicator.updated_at,
                tags=[tag.name for tag in indicator.tags],
                path=f"/indicators/{indicator.id}",
            )
            for indicator in indicators
        ],
    )
