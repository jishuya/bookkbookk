ALTER TABLE books
  ADD COLUMN story_ribbon smallint CHECK (story_ribbon BETWEEN 0 AND 3);
