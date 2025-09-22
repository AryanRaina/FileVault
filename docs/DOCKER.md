# Docker setup for local development

This repository includes a docker-compose setup to run the full stack locally:

- Postgres 16
- Redis 7
- Go backend (port 9090)
- Next.js frontend (port 3000)

## Prerequisites

- Docker Desktop (Windows/macOS) or Docker Engine (Linux)
- Optional: Node.js 20+ to run the frontend locally

## Quick start (Windows PowerShell)

From the repo root:

```powershell
# Build and start all services (DB, Redis, Backend, Frontend)
docker compose up -d --build

# View logs
docker compose logs -f backend

# Stop services
docker compose down
```

Once running:

- Frontend: http://localhost:3000
- Backend API: http://localhost:9090
- Postgres: localhost:5432 (user: postgres, pass: postgres, db: filevault)
- Redis: localhost:6379

The backend container mounts `backend/data/storage` to persist uploaded content locally under the repo.

The frontend is built with `NEXT_PUBLIC_API_URL=http://localhost:9090` so browser requests go to the backend on the host.

## Frontend development (optional)

If you prefer HMR during development, you can run the frontend on the host:

```powershell
cd frontend
npm install
npm run dev
```

The dev server proxies API calls to `http://localhost:9090` via `NEXT_PUBLIC_API_URL`.

## Environment notes

The backend reads these env vars (set via docker-compose):

- `DATABASE_URL`: `postgres://postgres:postgres@db:5432/filevault?sslmode=disable`
- `REDIS_ADDR`: `redis:6379`
- `STORAGE_PATH`: `/app/data/storage` (mounted to `backend/data/storage`)
- `RATE_RPS` and `RATE_BURST` (optional) for rate limiting

Migrations are applied automatically on server start.

## Common tasks

- Rebuild backend after code changes:
  ```powershell
  docker compose build backend; docker compose up -d backend; docker compose logs -f backend
  ```
- Reset Postgres data:
  ```powershell
  docker compose down -v; docker compose up -d --build
  ```

## Troubleshooting

- If the backend cannot reach Postgres, ensure the `db` service is healthy (`docker compose ps`). The backend waits on DB and Redis health via `depends_on`.
- If you have a local Postgres/Redis already on these ports, stop them or change the published ports in `docker-compose.yml`.

## Extending

The compose file already includes a `frontend` service. `NEXT_PUBLIC_API_URL` is set to `http://localhost:9090` so that browser requests from http://localhost:3000 reach the backend.
