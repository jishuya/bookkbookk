ALTER TABLE books ADD COLUMN isbn text, ADD COLUMN favorite boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX books_owner_isbn ON books(user_id, isbn) WHERE isbn IS NOT NULL;

CREATE TABLE reading_coin_rewards (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('pages', 'reflection', 'completion')),
  reward_key text NOT NULL,
  coins integer NOT NULL CHECK (coins > 0),
  PRIMARY KEY (user_id, kind, reward_key)
);

CREATE TABLE reading_growth (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  stage integer NOT NULL CHECK (stage BETWEEN 0 AND 5)
);

INSERT INTO reading_growth (user_id, stage)
SELECT user_id, LEAST(5, (SELECT count(DISTINCT attendance_required)
  FROM furniture WHERE attendance_required BETWEEN 1 AND count_days))
FROM (SELECT user_id, count(*) AS count_days FROM attendance_rewards GROUP BY user_id) AS attendance;
