ALTER TABLE attendance_rewards
  ADD COLUMN coins integer NOT NULL DEFAULT 10 CHECK (coins > 0);

ALTER TABLE attendance_rewards ALTER COLUMN coins SET DEFAULT 7;
