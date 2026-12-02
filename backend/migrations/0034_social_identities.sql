CREATE TABLE social_identities (
  provider text NOT NULL CHECK (provider IN ('kakao', 'naver', 'google')),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider)
);

ALTER TABLE users
  ALTER COLUMN email DROP NOT NULL,
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD CONSTRAINT users_password_credentials_check CHECK ((email IS NULL) = (password_hash IS NULL));
