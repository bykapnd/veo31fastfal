/*
  # Add second image field for Veo 3.1 first-last-frame support

  1. Changes
    - Add `image_url_2` column to `generation_history` table to support first-last-frame video generation
    - This allows users to upload 2 images (first frame + last frame) for more controlled video generation
  
  2. Migration Logic
    - Adds new column with IF NOT EXISTS check to ensure idempotency
    - Column is optional (nullable) as not all video generations will use 2 images
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'generation_history' AND column_name = 'image_url_2'
  ) THEN
    ALTER TABLE generation_history ADD COLUMN image_url_2 text;
  END IF;
END $$;
