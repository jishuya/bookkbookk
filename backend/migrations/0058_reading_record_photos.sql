ALTER TABLE reading_records ADD UNIQUE (user_id, id);

CREATE TABLE reading_record_photos (
  user_id uuid NOT NULL,
  record_id uuid NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 2 AND 5),
  image_id uuid NOT NULL,
  PRIMARY KEY (record_id, position),
  UNIQUE (image_id),
  FOREIGN KEY (user_id, record_id) REFERENCES reading_records(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, image_id) REFERENCES images(user_id, id)
);
