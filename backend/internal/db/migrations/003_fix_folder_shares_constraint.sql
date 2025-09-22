-- 003_fix_folder_shares_constraint.sql
-- Fix the corrupted foreign key constraint on folder_shares table

-- Drop the problematic constraint
ALTER TABLE folder_shares DROP CONSTRAINT IF EXISTS folder_shares_shared_by_user_id_fkey;

-- Recreate the constraint properly
ALTER TABLE folder_shares ADD CONSTRAINT folder_shares_shared_by_user_id_fkey 
    FOREIGN KEY (shared_by_user_id) REFERENCES users(id) ON DELETE CASCADE;

-- Also ensure the shared_with_user_id constraint is correct
ALTER TABLE folder_shares DROP CONSTRAINT IF EXISTS folder_shares_shared_with_user_id_fkey;
ALTER TABLE folder_shares ADD CONSTRAINT folder_shares_shared_with_user_id_fkey 
    FOREIGN KEY (shared_with_user_id) REFERENCES users(id) ON DELETE CASCADE;

-- Ensure folder_id constraint is correct too
ALTER TABLE folder_shares DROP CONSTRAINT IF EXISTS folder_shares_folder_id_fkey;
ALTER TABLE folder_shares ADD CONSTRAINT folder_shares_folder_id_fkey 
    FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE CASCADE;