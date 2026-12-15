-- PostgreSQL 14 only accepts individual ranges in range_agg.
CREATE AGGREGATE reading_range_union(int4multirange) (
  SFUNC = multirange_union,
  STYPE = int4multirange,
  INITCOND = '{}'
);

-- A cumulative entry through page N covers the inclusive interval 1..N.
CREATE VIEW reading_page_spans AS
SELECT id, user_id, book_id, created_at, last_page, page_ranges,
  COALESCE(read_on, (created_at AT TIME ZONE 'Asia/Seoul')::date) AS day,
  CASE WHEN last_page IS NULL THEN page_ranges
    ELSE int4multirange(int4range(1, last_page + 1)) END AS covered
FROM reading_records
WHERE last_page IS NOT NULL OR page_ranges <> '{}';

-- Assign each page to its earliest reading day, breaking ties deterministically.
CREATE OR REPLACE VIEW reading_record_progress AS
SELECT id, user_id, book_id, day,
  reading_page_count(covered - COALESCE(reading_range_union(covered) OVER (
    PARTITION BY user_id, book_id ORDER BY day, created_at, id
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
  ), '{}'::int4multirange)) AS pages_read
FROM reading_page_spans;

CREATE FUNCTION reading_completion_day(target uuid, total integer) RETURNS date
LANGUAGE sql STABLE STRICT
RETURN (SELECT max(day) FROM reading_record_progress
  WHERE book_id = target AND pages_read > 0 HAVING sum(pages_read) = total);

-- Reward history is monotonic even if a record is later shortened.
UPDATE books b SET recorded_page_ranges = b.recorded_page_ranges + c.covered,
  range_completed_on = CASE WHEN c.has_ranges THEN reading_completion_day(b.id, b.total_pages)
    ELSE b.range_completed_on END
FROM (SELECT book_id, reading_range_union(covered) AS covered, bool_or(page_ranges <> '{}') AS has_ranges
  FROM reading_page_spans GROUP BY book_id HAVING max(last_page) IS NOT NULL) c
WHERE c.book_id = b.id;
