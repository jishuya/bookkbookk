CREATE TABLE furniture_concept_items (
  position integer PRIMARY KEY CHECK (position > 0),
  concept text NOT NULL,
  item_id text NOT NULL UNIQUE REFERENCES furniture(id)
);

WITH concepts(sequence, concept, name, character_name, color) AS (
  VALUES
    (1, 'emerald', '에메랄드', '에메랄드 사자', '#27865d'),
    (2, 'aladdin', '알라딘', '아라비안 고양이', '#8063ac'),
    (3, 'cloud', '콩나물', '콩나무 토끼', '#79a66e'),
    (4, 'cookie', '과자', '쿠키 곰돌이', '#b68157'),
    (5, 'forest', '브레멘 음악대의 숲', '브레멘 여우', '#698451'),
    (6, 'mermaid', '인어공주의 바닷속 책방', '보라 물범', '#8a77ab'),
    (7, 'midnight', '한밤중의 북카페', '별빛 토끼', '#656da6'),
    (8, 'petal', '꽃잎 도서관', '꽃잎 토끼', '#cf849d'),
    (9, 'pinocchio', '피노키오', '피노키오', '#aa784a'),
    (10, 'planet', '어린 왕자의 작은 별', '작은 별 토끼', '#cf9d4b'),
    (11, 'rabbit', '토끼와 티파티', '이상한 나라의 토끼', '#8595bf'),
    (12, 'rose', '라푼젤의 장미 탑', '장미탑 토끼', '#b97384')
), slots(position, category, label) AS (
  VALUES (1, 'rug', '러그'), (2, 'table', '테이블'), (3, 'shelf', '책장'),
    (4, 'sofa', '소파'), (5, 'wall', '벽지'), (6, 'floor', '바닥'),
    (7, 'awning', '어닝'), (8, 'signboard', '간판'), (9, 'decor', '캐릭터')
), items AS (
  SELECT (sequence - 1) * 9 + position AS position, concept, category,
    CASE WHEN category = 'decor' THEN character_name ELSE name || ' ' || label END AS name,
    color
  FROM concepts CROSS JOIN slots
), added AS (
  INSERT INTO furniture (id, category, name, color, price)
  SELECT 'collection-' || concept || '-' || category, category, name, color, 0 FROM items
  RETURNING id
)
INSERT INTO furniture_concept_items (position, concept, item_id)
SELECT position, concept, id FROM items JOIN added ON id = 'collection-' || concept || '-' || category;

CREATE TABLE furniture_concept_progress (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  next_position integer NOT NULL CHECK (next_position >= 2),
  steps integer NOT NULL DEFAULT 0 CHECK (steps BETWEEN 0 AND 2),
  activity_day date,
  credited_steps integer NOT NULL DEFAULT 0 CHECK (credited_steps BETWEEN 0 AND 3),
  awarded_on date NOT NULL
);

-- Recognize users who already reached the first collection's attendance requirement.
WITH opened AS (
  INSERT INTO furniture_concept_progress (user_id, next_position, awarded_on)
  SELECT user_id, 2, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date
  FROM attendance_rewards GROUP BY user_id HAVING count(*) >= 10
  RETURNING user_id
)
INSERT INTO inventory (user_id, item_id, paid)
SELECT user_id, item_id, 0 FROM opened CROSS JOIN furniture_concept_items WHERE position = 1;
