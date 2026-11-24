CREATE TABLE app_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX app_sessions_user_idx ON app_sessions(user_id);
CREATE INDEX app_sessions_expiry_idx ON app_sessions(expires_at);
