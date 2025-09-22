# Setup Guide

This guide explains how to run the backend (Go) API and the frontend (Next.js) app on Windows using PowerShell. It also covers required services (PostgreSQL and Redis) and environment variables.

## Prerequisites

- Windows 10/11 with PowerShell
- Go 1.21+
- Node.js 18+ and npm
- PostgreSQL 14+ running locally
- Redis 6+ running locally (optional but recommended for rate limiting)

## 1) Backend setup (API)

Environment variables (create a `.env` file in `backend/` or set in your shell):

- `DATABASE_URL` (required): PostgreSQL connection string, e.g.
  - `postgres://postgres:postgres@localhost:5432/filevault?sslmode=disable`
- `JWT_SECRET` (optional): Secret for JWT signing; defaults to `secret` if unset.
- `STORAGE_PATH` (optional): Directory for file blobs. Default: `./data/storage`.
- `REDIS_ADDR` (optional): Redis host. Default: `localhost:6379`.
- `RATE_RPS` (optional): Requests/second per user (integer). Default: `2`.
- `RATE_BURST` (optional): Burst allowance (integer). Default: `0`.

Install dependencies and run:

```powershell
# From the backend folder
cd backend

# Ensure Go modules are ready
go mod download

# Run the server
go run ./cmd/server
```

The API listens at http://localhost:9090.

Migrations are applied automatically on startup from `internal/db/migrations` (001..003). Data files are written under `backend/data/storage` by default.

### PostgreSQL quickstart

Create a database named `filevault` (or your own name used in `DATABASE_URL`).

```powershell
# Example using psql (adjust path/creds)
psql -U postgres -h localhost -c "CREATE DATABASE filevault;"
```

### Redis quickstart

Redis is used for rate limiting. If Redis is not reachable, the limiter fails open (no limiting). On Windows you can use Docker or `redis-server` from WSL.

```powershell
# Example with Docker Desktop
docker run --name redis -p 6379:6379 -d redis:7
```

## 2) Frontend setup (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

The app is served at http://localhost:3000 and calls the backend at http://localhost:9090 (see `frontend/utils/api.ts`).

## 3) First-time admin

- The very first user to sign up is automatically promoted to admin.
- Alternatively, a temporary endpoint exists: `POST /admin/promote-first` (no auth) to promote the first user if no admin exists.

## 4) Common issues

- 401/403 errors: ensure you send `Authorization: Bearer <token>` returned by `/login`.
- CORS: backend allows `http://localhost:3000` and `http://localhost:3001` by default.
- Upload limits: multipart form parsing is capped at ~200MB per request in code.
- Quotas: default per-user quota is 10 MB (`quotas` table). The upload handler checks quota only when the file content is new (deduplicated content doesn’t count twice).

## 5) Build and production notes

- Use a strong `JWT_SECRET` in production.
- Put the storage directory on durable, backed-up disks.
- Terminate TLS at a reverse proxy or run the API behind HTTPS.
- Consider replacing the simple Redis fixed-window limiter with a token bucket if needed.
