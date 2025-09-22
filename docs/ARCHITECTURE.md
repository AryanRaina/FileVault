# Architecture Overview

This project is a simple file vault with deduplicated storage, JWT auth, per-user rate limiting, and sharing (public links and user-to-user permissions).

## High-level design

- Frontend: Next.js app in `frontend/` that interacts with the API using `fetch` wrappers in `utils/api.ts`.
- Backend: Go HTTP server in `backend/` using gorilla/mux. Postgres persists metadata; file blobs are stored on the local filesystem.
- Database: Postgres schema and migrations under `backend/internal/db/migrations`.
- Storage: Content-addressed blobs stored by SHA-256 under `backend/data/storage` (configurable via `STORAGE_PATH`).
- Auth: JWT based. Claims include `user_id` and `is_admin`. Admin check is validated against DB on sensitive endpoints to avoid stale claims.
- Rate limiting: Redis-backed fixed window per user (2 rps by default) via `internal/rate` + `middleware.RateLimitMiddleware`.

## Request flow

1. Client sends HTTP requests to API with optional `Authorization: Bearer <jwt>` header.
2. Handlers parse or validate JWT using `internal/auth`. Some endpoints also verify admin via DB.
3. Business logic accesses Postgres through `sqlx` queries; file content is written/read via `internal/storage.LocalStorage`.
4. Responses are JSON (for metadata) or file streams for downloads.

## Deduplication model

- When uploading, the server computes SHA-256 of the file bytes.
- If `file_content` has no row for that SHA, the content is written once to disk and a row is created with `reference_count = 1`.
- Otherwise, only metadata is inserted into `files` and the `file_content.reference_count` is incremented.
- Deleting a file decrements the reference count and removes the blob and row when it reaches zero.

## Sharing model

- File visibility is controlled by:
  - `files.is_public` and `files.public_hash` for public links.
  - `file_shares` for user-to-user shares.
  - If a folder is public (`folders.public_hash` is set), its contents are listable via public folder API, but each file’s public download still requires its own `public_hash`.

## Modules

- `internal/auth`: JWT creation/validation, bcrypt auth, admin checks.
- `internal/db`: DB init and shared DTOs.
- `internal/handlers`: HTTP endpoints for users, uploads, downloads, folders, shares, and stats.
- `internal/middleware`: JWT auth helper and per-user rate limiting.
- `internal/quota`: quota helpers (used by upload handler).
- `internal/rate`: Redis-backed fixed window limiter.
- `internal/storage`: Local filesystem storage for blobs.
- `internal/utils`: Secure random hash generation and validation.

## Notable decisions

- Public identifiers are 32 hex chars, separate from internal numeric IDs.
- Public folder listing is supported via `/public/folders/{hash}`; file downloads use `/public/files/{hash}` or authenticated `/files/download?id={hash}`.
- MIME type validation is strict: extension must match detected content-type (with specific allowances for Office OpenXML ZIP signatures).

## Limitations and future work

- Rate limiter is a simple fixed-window; consider token-bucket.
- Uploads currently read into memory; switch to streaming for large files.
- No background cleanup task; deletes run inline in the request.
- No object storage integration; local FS only.
- No CSRF protection required (API-only) but consider for web forms.
