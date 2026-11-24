CREATE TABLE app_push_subscriptions (
  endpoint text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  session_hash text NOT NULL REFERENCES app_sessions(token_hash) ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_push_user_idx ON app_push_subscriptions(user_id);
CREATE INDEX app_push_session_idx ON app_push_subscriptions(session_hash);
