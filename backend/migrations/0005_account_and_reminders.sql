ALTER TABLE app_users ADD COLUMN email_verified_at timestamptz;
-- Preserve access for accounts created before verification was available.
UPDATE app_users SET email_verified_at = now();
CREATE TABLE bookku_email_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify', 'reset')),
  expires_at timestamptz NOT NULL,
  UNIQUE (user_id, purpose)
);

CREATE TABLE bookku_visits (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  last_visit timestamptz NOT NULL DEFAULT now(),
  cycle uuid NOT NULL DEFAULT gen_random_uuid()
);

-- Session hashes still bind browser management to the current login. Device reminders
-- can outlive the login session, which expires before the 14- and 30-day thresholds.
ALTER TABLE app_push_subscriptions DROP CONSTRAINT app_push_subscriptions_session_hash_fkey;

CREATE TABLE bookku_reminder_deliveries (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  cycle uuid NOT NULL,
  endpoint text NOT NULL REFERENCES app_push_subscriptions(endpoint) ON DELETE CASCADE,
  threshold integer NOT NULL CHECK (threshold IN (3, 7, 14, 30)),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, cycle, endpoint, threshold)
);
