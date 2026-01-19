# Local Development (uv + bun)

## Backend (uv)
1. Create a venv (optional, uv can manage one):
   - `uv venv`
2. Install dependencies:
   - `uv sync --project backend`
3. Run the API:
   - `uv run --project backend uvicorn backend.main:app --reload`

## Frontend (bun)
1. Install dependencies:
   - `cd frontend && bun install`
2. Run the dev server:
   - `bun dev`

## Notes
- REST base: `http://localhost:8000/api`
- WS base: `ws://localhost:8000`
