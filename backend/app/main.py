from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

from app.config import get_settings
from app.database import Base, engine
from app.routers.analysis import router as analysis_router
from app.routers.indicators import router as indicators_router
from app.routers.parse import router as parse_router
from app.routers.rss import router as rss_router
from app.routers.stats import router as stats_router
from app.routers.tags import router as tags_router

settings = get_settings()

STATIC_DIR = (Path(__file__).resolve().parent / "static").resolve()
INDEX_FILE = STATIC_DIR / "index.html"


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.include_router(parse_router)
app.include_router(indicators_router)
app.include_router(tags_router)
app.include_router(stats_router)
app.include_router(analysis_router)
app.include_router(rss_router)


@app.get("/health")
def healthcheck() -> dict[str, str]:
    return {"status": "ok"}


# The built frontend lives in app/static and is served from this same origin,
# so the app needs no CORS layer and the UI needs no API base URL.
# Registered last so every API route above wins the match.
@app.get("/{spa_path:path}", include_in_schema=False)
def serve_frontend(spa_path: str) -> FileResponse:
    if spa_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")

    if not INDEX_FILE.is_file():
        raise HTTPException(
            status_code=503,
            detail="Frontend build is missing. Run `npm run build` in frontend/.",
        )

    asset = (STATIC_DIR / spa_path).resolve()
    if spa_path and asset.is_relative_to(STATIC_DIR) and asset.is_file():
        return FileResponse(asset)

    # Unknown paths fall through to index.html so client-side routes reload cleanly.
    return FileResponse(INDEX_FILE)
