/*
  # Add default value for credits columns

  1. Changes
    - Set default value of 0 for users.credits column
    - Set default value of 0 for api_keys.credits column
    - Make credits columns NOT NULL with default 0
  
  2. Security
    - No changes to RLS policies
*/

-- Set default for users.credits and make it NOT NULL
ALTER TABLE users 
  ALTER COLUMN credits SET DEFAULT 0,
  ALTER COLUMN credits SET NOT NULL;

-- Set default for api_keys.credits and make it NOT NULL
ALTER TABLE api_keys 
  ALTER COLUMN credits SET DEFAULT 0,
  ALTER COLUMN credits SET NOT NULL;