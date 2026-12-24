# PivotBox

PivotBox is a lightweight self-hosted security investigation app for a single operator. Register indicators, record their sources, and explore connections between URLs, hosts, samples, and other IOCs.

## Investigation workflow

1. On **Home**, paste one IOC per line. Use **Preview** to check each entry, then enter an optional **Note / Source** and comma-separated tags. New IOCs in the batch receive the same note, and tags apply to all submitted IOCs.
2. Save the batch. PivotBox registers each URL's IPv4 or domain host as a separate IOC and applies the intake tags to it. The source note belongs to the input IOC. Saving an IOC that already exists reuses its record and merges the submitted tags.
3. Open a saved IOC. After a multi-IOC save, use **Previous IOC** and **Next IOC** to move through the batch.
4. In **Connections**, use the research links, then enter a sample hash, domain, or other IOC with its own comma-separated tags and select **Link**. The linked IOC receives the source IOC's tags as well as the tags entered in the form. The saved connection and its tags appear on the current page, and focus returns to the IOC field for the next entry.

## Architecture

PivotBox runs as a single process on a single origin. FastAPI serves the API under
`/api` and serves the built React UI for every other path.

- `backend`: FastAPI + SQLAlchemy + SQLite, and the HTTP server for the whole app
- `frontend`: React + TypeScript + Vite + Tailwind source, built into `backend/app/static`
- `db`: SQLite file stored under `backend/data`
- `runtime`: one local process on a VPS or workstation
- `process manager`: PM2 (one app)

Because the UI and API share an origin, the app needs no CORS configuration and the
UI needs no API base URL. Node is required only to build the frontend, not to run it.

### Design choices

- Correlation and trend queries live in [`backend/app/services/analysis_service.py`](backend/app/services/analysis_service.py). Tag co-occurrence is a self-join on the tag link table. Shared-host clusters use the extracted host of URLs and the normalized value of domains.
- Graph drawing is one component, [`frontend/src/components/NetworkCanvas.tsx`](frontend/src/components/NetworkCanvas.tsx), shared by the detail view and the tag network. Positions come from a deterministic force layout in [`frontend/src/lib/forceLayout.ts`](frontend/src/lib/forceLayout.ts), so a graph never reshuffles between renders.
- Static UI delivery and the SPA fallback live in [`backend/app/main.py`](backend/app/main.py). API routes are matched first, unknown `/api/*` paths return JSON 404, and any other path returns `index.html` so client-side routes survive a reload.
- IOC classification and external link generation live in [`classifier.py`](backend/app/services/classifier.py) and [`link_builder.py`](backend/app/services/link_builder.py).
- `/api/parse` only parses and does not save. Saving happens through `POST /api/indicators`. This keeps parse-preview cheap and keeps future enrichment flows easier to extend.
- Tags are trimmed, lowercased, deduplicated, and created on demand.
- Duplicate indicators are deduplicated by normalized IOC value and type. Re-submitting the same IOC updates tags on the existing record instead of creating a new one.
- IOC input is refanged before classification so common defanged variants such as `hxxp`, `[.]`, `[.`, `.]`, `\.`, broken bracket patterns, schemeless URL forms, and IPv4 with port are normalized before storage.

## Directory layout

```text
.
├── backend
│   ├── app
│   │   ├── routers
│   │   ├── services
│   │   ├── static          # frontend build output, generated, not committed
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── models.py
│   │   └── schemas.py
│   ├── data
│   ├── tests
│   └── pyproject.toml
├── frontend                # UI source only; produces backend/app/static
│   ├── src
│   │   ├── components
│   │   ├── lib
│   │   ├── pages
│   │   ├── App.tsx
│   │   └── types.ts
│   ├── package.json
│   └── vite.config.ts
├── ecosystem.config.cjs
├── .env                    # single env file shared by both sides
└── .env.example
```

## Features

- Line-by-line preview and bulk intake on Home, including plain URLs and standalone Markdown URL links
- Automatic detection for:
  - `ipv4`
  - `ipv6`
  - `domain`
  - `url`
  - `hash_md5`
  - `hash_sha1`
  - `hash_sha256`
  - `email`
  - `x_account`
  - `package_candidate`
  - `unknown`
- Refang support for common defanged IOC formats before classification
- URL decomposition into host/path/query
- Embedded IOC extraction from raw text, including URL host pivots
- Schemeless URL detection for values such as `example[.]com/login` or `t[.]me/+invite`
- Detail view with notes, tags, extracted attributes, external research links, and Connections for linking and tagging related IOCs
- Network View with draggable nodes, single-click selection, and double-click navigation for saved indicators
- `Add all` for unsaved extracted IOCs in the detail view
- History with type, tag, and note filters, keyword search, and pagination
- Follow relations up to 3 steps out from an indicator or a tag, optionally through shared tags
- Tag Network view to visualize indicator-to-indicator connections within a selected tag
- Analysis view with intake-by-type over time, tag momentum, tag co-occurrence (with lift), and shared-host clusters
- Stats view with 7-, 30-, and 90-day ranges, type distribution, top tags, and total counts
- Edit view for notes, tags, and scores

## Run locally on Windows

Use Python 3.12 with `uv` and Node.js with npm. Run these commands from the project root in PowerShell.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

Push-Location frontend
npm ci
npm run build
Pop-Location

Set-Location backend
$env:UV_PROJECT_ENVIRONMENT = '.venv-windows'
uv sync --locked --no-install-project
.\.venv-windows\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open [PivotBox on localhost](http://localhost:8000/) or check [service health](http://localhost:8000/health). Run Uvicorn from `backend` so the default SQLite path resolves to `backend/data/pivotbox.db`.

## Deploy with PM2 on Linux

The PM2 configuration expects the project at `/var/www/pivotbox` and serves the app on port 8000. Point the reverse proxy at `127.0.0.1:8000`.

```sh
cd /var/www/pivotbox
test -e .env || cp .env.example .env
(cd backend && uv sync --locked)
(cd frontend && npm ci && npm run build)
pm2 start ecosystem.config.cjs
pm2 save
```

## Development

Run the backend and the Vite dev server side by side to get hot reload. The dev server
proxies `/api`, `/rss`, and `/health` to the backend, so the UI code stays identical to
production.

```sh
# From backend
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# From frontend in a separate terminal
npm run dev
```

On Windows, set `UV_PROJECT_ENVIRONMENT` to `.venv-windows` as in the local setup.

## Environment variables

- `DATABASE_URL`: SQLAlchemy database URL
- `VITE_DEV_API_TARGET`: optional; backend origin the dev server proxies to (default `http://127.0.0.1:8000`)

## API overview

- `POST /api/parse`
- `GET /api/indicators`
- `POST /api/indicators`
- `GET /api/indicators/{id}`
- `GET /api/indicators/{id}/edit`
- `PUT /api/indicators/{id}`
- `DELETE /api/indicators/{id}`
- `GET /api/indicators/{id}/network`
- `POST /api/indicators/{id}/relations`
- `DELETE /api/indicators/{id}/relations/{related_indicator_id}`
- `POST /api/indicators/{id}/relations/by-tag`
- `GET /api/stats`
- `GET /api/analysis/correlation`
- `GET /api/analysis/trends`
- `GET /api/tags`
- `GET /api/tags/network`
- `POST /api/tags`
- `DELETE /api/tags/unused`
- `GET /rss`
- `GET /health`

## Development notes

- Startup creates the SQLite schema. A new database starts empty.
- No API keys or external API dependencies are required for MVP.
- The UI calls the API at the relative path `/api`, so there is no build-time API origin to configure and no CORS layer in the app.
- `npm run build` writes into `backend/app/static`, which is generated and git-ignored. The backend returns 503 with a hint if that build is missing.
- PM2 runs the one process with `uv run uvicorn`.
- `GET /api/indicators` supports `limit` and `offset`; the frontend History view uses these for pagination.
- `POST /api/indicators` accepts `register_url_host: true` to save a URL and its IPv4 or domain host in the same transaction. The Home form enables this option.
- `POST /api/indicators/{id}/relations` accepts optional `tags` to add to the linked IOC alongside the source IOC's tags.
- URL external links are generated from the extracted host. For URL indicators, VirusTotal links to the host as either an IP or domain view, and urlscan links to the extracted host.
- `GET /api/tags/network` returns graph-ready `nodes` and `edges` for a selected tag. `depth` (0-3) also follows relations out of the tag.
- `GET /api/indicators/{id}/network` returns the same shape around one indicator, with `depth` 1–3 steps out. Both endpoints accept `via_tags=true` to step across tags carried by 2–30 indicators. The response lists those tags in `bridge_tags` and sets `truncated` when the 400-node expansion limit prevents more nodes from being added. The graph retains all starting nodes.
- A lone word such as `hello` is `unknown`. Package names need a scope, a separator (`left-pad`), or a prefix: `npm:`, `pypi:`, `gem:`, `cargo:`, `nuget:`.
- `example.com:8080` is stored as the domain `example.com` with the port in `extracted`, like an IPv4 with a port. URL hosts are lowercased; paths keep their case.
- Inputs such as `http://example.com:abc/path` and `http://example.com:65536/path` are classified as `unknown`.
- `GET /api/stats` returns total counts, counts by type, top tags, and the last 7 days of additions.
- `GET /api/analysis/correlation` returns tag pairs with a lift score and hosts shared by several indicators. Lift is `pair_count * total / (count_a * count_b)`: 1.0 means the tags are independent, higher means they travel together.
- `GET /api/analysis/trends` returns per-day counts split by type, plus tag momentum comparing the last N days against the N before.
- The UI has no external font or CDN dependency; it uses system fonts so it renders identically offline.

## Future extension points

- Add enrichment adapters for Shodan, VirusTotal, urlscan, OpenSearch, or custom services under `backend/app/services/`.
- Persist analyst-adjusted graph layouts or saved network views.
- Add cases, attachments, screenshots, and analyst workspaces on top of the existing indicator model.
- Add authentication later at the router layer without rewriting the current data model.
- Add i18n and Japanese UI in the frontend without changing API contracts.

## Verification

- From `backend`, run `uv run python -m unittest discover -s tests -v` to check classification, intake, and graph expansion.
- From `frontend`, run `npm run build` to type-check and build the UI.
- Use [`/health`](http://localhost:8000/health) for a local server check and [`/docs`](http://localhost:8000/docs) for the live API schema.

## Not implemented in MVP

- External API enrichment
- Short URL expansion
- DNS/Whois collection inside the app
- Persisted graph layout storage
- File upload or screenshot storage
- Authentication
