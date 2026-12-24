from fastapi import APIRouter, Depends

from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import ParseRequest, ParseResponse
from app.services.indicator_service import parse_value

router = APIRouter(prefix="/api", tags=["parse"])


@router.post("/parse", response_model=ParseResponse)
def parse_indicator(payload: ParseRequest, db: Session = Depends(get_db)) -> ParseResponse:
    return parse_value(payload.value, db)
