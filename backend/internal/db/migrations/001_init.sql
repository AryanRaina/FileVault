-- 001_init.sql
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  is_admin BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE TABLE IF NOT EXISTS folders (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(name, owner_id, parent_id)
);

CREATE TABLE IF NOT EXISTS files (
  id SERIAL PRIMARY KEY,
  filename TEXT NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
  sha256 TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  original_size BIGINT NOT NULL,
  uploaded_size BIGINT NOT NULL,
  mime TEXT,
  upload_date TIMESTAMP WITH TIME ZONE DEFAULT now(),
  downloads BIGINT DEFAULT 0,
  is_public BOOLEAN DEFAULT FALSE,
  tags TEXT[] DEFAULT '{}',
  reference_count INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS file_shares (
  id SERIAL PRIMARY KEY,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  shared_with_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  shared_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(file_id, shared_with_user_id)
);

CREATE TABLE IF NOT EXISTS folder_shares (
  id SERIAL PRIMARY KEY,
  folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  shared_with_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  shared_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(folder_id, shared_with_user_id)
);

CREATE TABLE IF NOT EXISTS file_content (
  sha256 TEXT PRIMARY KEY,
  storage_path TEXT NOT NULL,
  size BIGINT NOT NULL,
  reference_count INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_files_sha ON files (sha256);
CREATE INDEX IF NOT EXISTS idx_files_owner ON files (owner_id);
CREATE INDEX IF NOT EXISTS idx_files_folder ON files (folder_id);
CREATE INDEX IF NOT EXISTS idx_files_public ON files (is_public);
CREATE INDEX IF NOT EXISTS idx_files_tags ON files USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_file_shares_file ON file_shares (file_id);
CREATE INDEX IF NOT EXISTS idx_file_shares_user ON file_shares (shared_with_user_id);
CREATE INDEX IF NOT EXISTS idx_folder_shares_folder ON folder_shares (folder_id);
CREATE INDEX IF NOT EXISTS idx_folder_shares_user ON folder_shares (shared_with_user_id);

CREATE TABLE IF NOT EXISTS quotas (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  limit_bytes BIGINT NOT NULL DEFAULT 10485760  -- 10 MB default
);
