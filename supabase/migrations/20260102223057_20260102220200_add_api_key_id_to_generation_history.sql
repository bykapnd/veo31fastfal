/*
  # Add api_key_id to generation_history

  1. Changes
    - Add `api_key_id` column to generation_history table
    - This column references which API key was used for the generation
    - Nullable because legacy generations don't have this information
    - Foreign key constraint with SET NULL on delete
  
  2. Notes
    - Enables tracking which API key was used for each video generation
    - When an API key is deleted, the api_key_id is set to NULL
*/

-- Add api_key_id column
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'generation_history' AND column_name = 'api_key_id'
  ) THEN
    ALTER TABLE generation_history ADD COLUMN api_key_id uuid;
  END IF;
END $$;

-- Add foreign key constraint with SET NULL on delete
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'generation_history_api_key_id_fkey'
  ) THEN
    ALTER TABLE generation_history
    ADD CONSTRAINT generation_history_api_key_id_fkey
    FOREIGN KEY (api_key_id) 
    REFERENCES api_keys(id) 
    ON DELETE SET NULL;
  END IF;
END $$;