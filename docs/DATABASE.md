# Database Overview

Schema is defined by migrations in `backend/internal/db/migrations`.

## Tables

- users
  - id SERIAL PK
  - email TEXT UNIQUE
  - password_hash TEXT (bcrypt)
  - is_admin BOOLEAN
  - created_at TIMESTAMPTZ

- folders
  - id SERIAL PK
  - name TEXT
  - owner_id FK → users(id) ON DELETE CASCADE
  - parent_id FK → folders(id) ON DELETE CASCADE (nested folders)
  - public_hash TEXT UNIQUE (002)
  - created_at TIMESTAMPTZ
  - UNIQUE(name, owner_id, parent_id)

- files
  - id SERIAL PK
  - filename TEXT
  - owner_id FK → users(id) ON DELETE CASCADE
  - folder_id FK → folders(id) ON DELETE SET NULL
  - sha256 TEXT (content address)
  - storage_path TEXT
  - original_size BIGINT
  - uploaded_size BIGINT
  - mime TEXT
  - upload_date TIMESTAMPTZ DEFAULT now()
  - downloads BIGINT DEFAULT 0
  - is_public BOOLEAN DEFAULT false
  - public_hash TEXT UNIQUE (002)
  - tags TEXT[] DEFAULT '{}'
  - reference_count INTEGER DEFAULT 1 (metadata-level reference)

- file_content
  - sha256 TEXT PK
  - storage_path TEXT
  - size BIGINT
  - reference_count INTEGER DEFAULT 0 (content-level reference)
  - created_at TIMESTAMPTZ

- file_shares
  - id SERIAL PK
  - file_id FK → files(id) ON DELETE CASCADE
  - shared_with_user_id FK → users(id) ON DELETE CASCADE
  - shared_by_user_id FK → users(id) ON DELETE CASCADE
  - created_at TIMESTAMPTZ
  - UNIQUE(file_id, shared_with_user_id)

- folder_shares
  - id SERIAL PK
  - folder_id FK → folders(id) ON DELETE CASCADE
  - shared_with_user_id FK → users(id) ON DELETE CASCADE
  - shared_by_user_id FK → users(id) ON DELETE CASCADE
  - created_at TIMESTAMPTZ
  - UNIQUE(folder_id, shared_with_user_id)

- quotas
  - user_id PK, FK → users(id)
  - limit_bytes BIGINT DEFAULT 10 MiB

## Indices

- files: `idx_files_sha`, `idx_files_owner`, `idx_files_folder`, `idx_files_public`, GIN on `tags`, `idx_files_public_hash`
- shares: `idx_file_shares_*`, `idx_folder_shares_*`
- folders: `idx_folders_public_hash`

## Notes

- Deduplication relies on `file_content` keyed by `sha256`. Each `files` row references a `sha256` and increments the content `reference_count`.
- Deleting a file decrements the count; when zero the blob is removed from disk and `file_content`.
- Public links use `public_hash` on `files` (download) and `folders` (public listing route).
