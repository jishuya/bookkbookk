ALTER TABLE books
  ADD COLUMN reading_started_on date,
  ADD COLUMN reading_ended_on date,
  ADD CONSTRAINT books_reading_schedule_order
    CHECK (reading_started_on <= reading_ended_on);
