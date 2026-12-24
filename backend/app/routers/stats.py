from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Indicator, IndicatorRelation, Tag, indicator_tags
from app.schemas import StatsCountItem, StatsDailyCount, StatsResponse

router = APIRouter(prefix="/api/stats", tags=["stats"])


@router.get("", response_model=StatsResponse)
def get_stats(days: int = Query(default=7, ge=7, le=90), db: Session = Depends(get_db)) -> StatsResponse:
    if days not in {7, 30, 90}:
        days = 7
    total_indicators = db.scalar(select(func.count(Indicator.id))) or 0
    total_tags = db.scalar(select(func.count(Tag.id))) or 0
    total_relations = db.scalar(select(func.count(IndicatorRelation.id))) or 0

    type_rows = db.execute(
        select(Indicator.type, func.count(Indicator.id).label("count"))
        .group_by(Indicator.type)
        .order_by(func.count(Indicator.id).desc(), Indicator.type.asc())
    ).all()

    tag_rows = db.execute(
        select(Tag.name, func.count(indicator_tags.c.indicator_id).label("count"))
        .outerjoin(indicator_tags, indicator_tags.c.tag_id == Tag.id)
        .group_by(Tag.id, Tag.name)
        .order_by(func.count(indicator_tags.c.indicator_id).desc(), Tag.name.asc())
        .limit(10)
    ).all()

    today = date.today()
    daily_counts = {today - timedelta(days=day_offset): 0 for day_offset in range(days - 1, -1, -1)}
    daily_rows = db.execute(
        select(func.date(Indicator.created_at).label("created_date"), func.count(Indicator.id).label("count"))
        .where(Indicator.created_at >= today - timedelta(days=days - 1))
        .group_by(func.date(Indicator.created_at))
    ).all()
    for row in daily_rows:
        created_date = date.fromisoformat(row.created_date)
        if created_date in daily_counts:
            daily_counts[created_date] = row.count

    return StatsResponse(
        total_indicators=total_indicators,
        total_tags=total_tags,
        total_relations=total_relations,
        daily_added=[StatsDailyCount(date=day.isoformat(), count=count) for day, count in daily_counts.items()],
        by_type=[StatsCountItem(label=row.type, count=row.count) for row in type_rows],
        top_tags=[StatsCountItem(label=row.name, count=row.count) for row in tag_rows],
    )
