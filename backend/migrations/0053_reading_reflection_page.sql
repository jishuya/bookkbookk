ALTER TABLE reading_records ADD COLUMN reflection_page integer CHECK (reflection_page BETWEEN 1 AND 100000);
