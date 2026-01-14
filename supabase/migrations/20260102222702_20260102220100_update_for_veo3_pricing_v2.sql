/*
  # Update Schema for Google Veo 3.1 Fast

  1. Changes to Tables
    - `credit_pricing`
      - Drop unique constraint on duration
      - Add `audio_enabled` (boolean) - Whether audio generation is enabled
      - Create composite unique constraint on (duration, audio_enabled)
    
    - `generation_history`
      - Add `resolution` (text) - Video resolution (720p or 1080p)
      - Add `audio_enabled` (boolean) - Whether audio was generated
  
  2. Data Migration
    - Clear existing pricing data
    - Insert new pricing structure for Veo 3 Fast
      - Audio off: 4s=0.4, 6s=0.6, 8s=0.8
      - Audio on: 4s=0.6, 6s=0.9, 8s=1.2
  
  3. Notes
    - Maintains backward compatibility with existing history records
    - Admin panel will be able to edit these prices
*/

-- Drop the unique constraint on duration
ALTER TABLE credit_pricing DROP CONSTRAINT IF EXISTS credit_pricing_duration_key;

-- Add new columns to credit_pricing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'credit_pricing' AND column_name = 'audio_enabled'
  ) THEN
    ALTER TABLE credit_pricing ADD COLUMN audio_enabled boolean DEFAULT false;
  END IF;
END $$;

-- Add new columns to generation_history
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'generation_history' AND column_name = 'resolution'
  ) THEN
    ALTER TABLE generation_history ADD COLUMN resolution text DEFAULT '1080p';
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'generation_history' AND column_name = 'audio_enabled'
  ) THEN
    ALTER TABLE generation_history ADD COLUMN audio_enabled boolean DEFAULT false;
  END IF;
END $$;

-- Create composite unique constraint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'credit_pricing_duration_audio_key'
  ) THEN
    ALTER TABLE credit_pricing ADD CONSTRAINT credit_pricing_duration_audio_key UNIQUE (duration, audio_enabled);
  END IF;
END $$;

-- Clear existing pricing data
DELETE FROM credit_pricing;

-- Insert new pricing structure for Google Veo 3.1 Fast
-- Audio off pricing
INSERT INTO credit_pricing (duration, audio_enabled, price) VALUES
(4, false, 0.4),
(6, false, 0.6),
(8, false, 0.8);

-- Audio on pricing
INSERT INTO credit_pricing (duration, audio_enabled, price) VALUES
(4, true, 0.6),
(6, true, 0.9),
(8, true, 1.2);