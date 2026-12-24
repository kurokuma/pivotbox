from fastapi import APIRouter, Depends, HTTPException

from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import PageTitleResponse, ParseRequest, ParseResponse
from app.services.indicator_service import parse_value
from app.services.page_title_service import PageTitleError, fetch_title_tag

router = APIRouter(prefix="/api", tags=["parse"])


@router.post("/parse", response_model=ParseResponse)
def parse_indicator(payload: ParseRequest, db: Session = Depends(get_db)) -> ParseResponse:
    return parse_value(payload.value, db)


@router.post("/page-title", response_model=PageTitleResponse)
def read_page_title(payload: ParseRequest) -> PageTitleResponse:
    try:
        return PageTitleResponse(tag=fetch_title_tag(payload.value))
    except PageTitleError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
