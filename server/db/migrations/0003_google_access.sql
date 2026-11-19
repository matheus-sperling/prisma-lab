ALTER TABLE invites
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('advisor', 'viewer')),
  ADD COLUMN IF NOT EXISTS google_subject text;

CREATE INDEX IF NOT EXISTS invites_google_subject_idx
  ON invites (google_subject) WHERE google_subject IS NOT NULL;
