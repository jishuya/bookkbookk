CREATE TABLE bookku_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/png', 'image/jpeg')),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 1 AND 2097152),
  UNIQUE (user_id, id)
);

CREATE TABLE bookku_books (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  title text NOT NULL,
  author text NOT NULL,
  total_pages integer NOT NULL CHECK (total_pages BETWEEN 1 AND 100000),
  cover_id uuid,
  featured_slot integer CHECK (featured_slot BETWEEN 1 AND 3),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (user_id, id),
  UNIQUE (user_id, featured_slot),
  FOREIGN KEY (user_id, cover_id) REFERENCES bookku_images(user_id, id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE bookku_records (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  book_id uuid NOT NULL,
  day date NOT NULL DEFAULT ((statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date),
  last_page integer CHECK (last_page >= 1),
  text text NOT NULL DEFAULT '',
  mood text NOT NULL DEFAULT '',
  drawing_id uuid,
  photo_id uuid,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY (user_id, book_id) REFERENCES bookku_books(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, drawing_id) REFERENCES bookku_images(user_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (user_id, photo_id) REFERENCES bookku_images(user_id, id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (last_page IS NOT NULL OR text <> '' OR mood <> '' OR drawing_id IS NOT NULL OR photo_id IS NOT NULL)
);
CREATE INDEX bookku_records_owner_day_idx ON bookku_records(user_id, day, created_at, id);

CREATE VIEW bookku_record_progress AS
SELECT r.*, COALESCE(last_page - lag(last_page) OVER (PARTITION BY book_id ORDER BY created_at, id), last_page, 0) AS pages_read
FROM bookku_records r WHERE last_page IS NOT NULL;

CREATE TABLE bookku_attendance_rewards (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  day date NOT NULL,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE bookku_furniture (
  id text PRIMARY KEY,
  category text NOT NULL,
  name text NOT NULL,
  color text NOT NULL,
  price integer NOT NULL CHECK (price >= 0),
  attendance_required integer NOT NULL DEFAULT 0 CHECK (attendance_required >= 0)
);
INSERT INTO bookku_furniture VALUES
  ('shelf-basic', 'shelf', '기본 원목 책장', '#b96b37', 0, 0),
  ('shelf-pink', 'shelf', '딸기 핑크 책장', '#e77a83', 180, 0),
  ('shelf-green', 'shelf', '민트 구름 책장', '#83a67c', 180, 0),
  ('shelf-blue', 'shelf', '무지개 책장', '#779abb', 240, 0),
  ('shelf-purple', 'shelf', '별빛 책장', '#a78eaf', 0, 30),
  ('sofa-basic', 'sofa', '분홍 소파', '#eaa79e', 0, 0),
  ('sofa-mint', 'sofa', '민트 소파', '#8cb7a0', 80, 0),
  ('table-basic', 'table', '원목 테이블', '#bc8148', 0, 0),
  ('table-honey', 'table', '꿀빛 테이블', '#e9ae61', 70, 0),
  ('plant-basic', 'plant', '작은 초록 화분', '#789650', 0, 0),
  ('plant-rose', 'plant', '장미 화분', '#e18c7f', 60, 0),
  ('light-basic', 'light', '따뜻한 조명', '#f8cf7f', 0, 0),
  ('light-star', 'light', '별빛 조명', '#f4aa67', 60, 0),
  ('wall-basic', 'wall', '크림 벽지', '#ffeed4', 0, 0),
  ('wall-rose', 'wall', '분홍 벽지', '#f7d5cc', 90, 0),
  ('rug-basic', 'rug', '복숭아 러그', '#e9af93', 0, 0),
  ('rug-cloud', 'rug', '구름 러그', '#b9c4dc', 80, 0),
  ('decor-basic', 'decor', '곰돌이 장식', '#d1a575', 0, 0),
  ('decor-star', 'decor', '별 장식', '#efc565', 0, 20);

CREATE TABLE bookku_inventory (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  item_id text NOT NULL REFERENCES bookku_furniture(id),
  paid integer NOT NULL CHECK (paid >= 0),
  PRIMARY KEY (user_id, item_id)
);
CREATE TABLE bookku_room (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  category text NOT NULL,
  item_id text NOT NULL REFERENCES bookku_furniture(id),
  PRIMARY KEY (user_id, category)
);
