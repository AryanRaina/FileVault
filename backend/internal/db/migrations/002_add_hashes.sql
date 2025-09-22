-- 002_add_hashes.sql
-- Add hash columns for secure public access

-- Add hash column to files table
ALTER TABLE files ADD COLUMN IF NOT EXISTS public_hash TEXT UNIQUE;

-- Add hash column to folders table  
ALTER TABLE folders ADD COLUMN IF NOT EXISTS public_hash TEXT UNIQUE;

-- Create indexes for hash lookups
CREATE INDEX IF NOT EXISTS idx_files_public_hash ON files (public_hash);
CREATE INDEX IF NOT EXISTS idx_folders_public_hash ON folders (public_hash);

-- Generate hashes for existing records
-- This will be handled by the application code
