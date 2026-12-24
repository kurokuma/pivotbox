from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import AnalysisCorrelationResponse, AnalysisTrendsResponse
from app.services.analysis_service import build_correlation, build_trends

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


@router.get("/correlation", response_model=AnalysisCorrelationResponse)
def get_correlation(
    limit: int = Query(default=25, ge=1, le=100),
    min_count: int = Query(default=2, ge=1, le=100),
    db: Session = Depends(get_db),
) -> AnalysisCorrelationResponse:
    return build_correlation(db, limit=limit, min_count=min_count)


@router.get("/trends", response_model=AnalysisTrendsResponse)
def get_trends(
    days: int = Query(default=30, ge=7, le=90),
    db: Session = Depends(get_db),
) -> AnalysisTrendsResponse:
    return build_trends(db, days=days)
