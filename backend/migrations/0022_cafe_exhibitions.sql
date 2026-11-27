ALTER TABLE books
  ADD COLUMN featured_reason text NOT NULL DEFAULT '' CHECK (char_length(featured_reason) <= 240);

CREATE TABLE cafe_exhibitions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  archived_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  books jsonb NOT NULL
);

CREATE INDEX cafe_exhibitions_user_id_id_idx ON cafe_exhibitions (user_id, id DESC);
