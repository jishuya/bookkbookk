DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM bookku_records
    WHERE day <> (created_at AT TIME ZONE 'Asia/Seoul')::date
  ) THEN
    RAISE EXCEPTION 'Stored reading dates differ from creation dates in Asia/Seoul';
  END IF;
END
$$;

DROP VIEW bookku_record_progress;

ALTER TABLE bookku_images RENAME TO images;
ALTER TABLE bookku_books RENAME TO books;
ALTER TABLE bookku_records RENAME TO reading_records;
ALTER TABLE bookku_attendance_rewards RENAME TO attendance_rewards;
ALTER TABLE bookku_furniture RENAME TO furniture;
ALTER TABLE bookku_inventory RENAME TO inventory;
ALTER TABLE bookku_room RENAME TO room;
ALTER TABLE bookku_email_tokens RENAME TO email_tokens;
ALTER TABLE bookku_visits RENAME TO visits;
ALTER TABLE bookku_reminder_deliveries RENAME TO reminder_deliveries;

ALTER TABLE reading_records DROP COLUMN day;
CREATE INDEX reading_records_owner_created_idx ON reading_records(user_id, created_at, id);

CREATE VIEW reading_record_progress AS
SELECT id, user_id, book_id, (created_at AT TIME ZONE 'Asia/Seoul')::date AS day,
  COALESCE(last_page - lag(last_page) OVER (PARTITION BY book_id ORDER BY created_at, id), last_page) AS pages_read
FROM reading_records
WHERE last_page IS NOT NULL;

ALTER TABLE app_users DROP COLUMN updated_at;
ALTER TABLE app_push_subscriptions DROP COLUMN updated_at;
ALTER TABLE reminder_deliveries DROP COLUMN claimed_at;
