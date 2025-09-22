File Vault — Deduplicated file storage with public links and sharing
==================================================================

Monorepo with a Go backend API and a Next.js frontend. Users can upload files, organize in folders, share via public links or with specific users, and view storage statistics with deduplication.

Quickstart

- Backend: Go API at http://localhost:9090
- Frontend: Next.js app at http://localhost:3000

Docs

- Setup: docs/SETUP.md
- Architecture: docs/ARCHITECTURE.md
- Database: docs/DATABASE.md
- OpenAPI: docs/openapi.yaml
- Docker: docs/DOCKER.md

Features

- JWT authentication; first user auto-admin (or POST /admin/promote-first)
- File uploads with strict MIME validation and content deduplication (SHA-256)
- Public file links and public folder listing
- Share with specific users (files/folders)
- Search by filename, owner, date, MIME, size, tags, and folder; include shared
- Per-user rate limiting via Redis (fail-open if Redis is unavailable)

Development

- Backend entrypoint: backend/cmd/server/main.go
- Core modules under backend/internal
- Frontend API client: frontend/utils/api.ts

Docker (local)

See docs/DOCKER.md for a docker-compose setup that runs Postgres, Redis, and the Go backend. The Next.js frontend is intended to run on your host with `npm run dev` for HMR.

License

For academic use as part of a capstone task. See repository terms.
