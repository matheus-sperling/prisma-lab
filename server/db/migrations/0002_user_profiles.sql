CREATE TABLE IF NOT EXISTS user_profiles (
  id text PRIMARY KEY,
  google_subject text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  avatar_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
