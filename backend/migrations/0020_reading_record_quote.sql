ALTER TABLE reading_records
  ADD COLUMN quote text NOT NULL DEFAULT '',
  DROP CONSTRAINT bookku_records_check,
  ADD CONSTRAINT reading_records_has_content CHECK (
    last_page IS NOT NULL OR text <> '' OR quote <> '' OR mood <> ''
    OR drawing_id IS NOT NULL OR photo_id IS NOT NULL
  );
