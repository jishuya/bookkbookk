ALTER TABLE reading_records
  ADD COLUMN read_on date,
  ADD COLUMN page_ranges int4multirange NOT NULL DEFAULT '{}',
  ADD COLUMN range_reward_pages integer NOT NULL DEFAULT 0 CHECK (range_reward_pages >= 0),
  DROP CONSTRAINT reading_records_has_content,
  ADD CONSTRAINT reading_records_has_content CHECK (
    page_ranges <> '{}' OR last_page IS NOT NULL OR text <> '' OR quote <> '' OR mood <> ''
    OR drawing_id IS NOT NULL OR photo_id IS NOT NULL
  ),
  ADD CONSTRAINT reading_records_range_date CHECK (
    page_ranges = '{}' OR (read_on IS NOT NULL AND last_page IS NULL)
  );

ALTER TABLE books
  ADD COLUMN recorded_page_ranges int4multirange NOT NULL DEFAULT '{}',
  ADD COLUMN range_completed_on date;

CREATE FUNCTION reading_page_count(ranges int4multirange) RETURNS integer
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN COALESCE((SELECT sum(upper(span) - lower(span)) FROM unnest(ranges) AS span), 0)::integer;

CREATE OR REPLACE VIEW reading_record_progress AS
WITH legacy AS (
  SELECT id, user_id, book_id, (created_at AT TIME ZONE 'Asia/Seoul')::date AS day,
    COALESCE(last_page - lag(last_page) OVER (PARTITION BY book_id ORDER BY created_at, id), last_page) AS pages_read
  FROM reading_records
  WHERE last_page IS NOT NULL
)
SELECT id, user_id, book_id, day, pages_read FROM legacy
UNION ALL
SELECT id, user_id, book_id, read_on, reading_page_count(page_ranges)
FROM reading_records
WHERE page_ranges <> '{}';
