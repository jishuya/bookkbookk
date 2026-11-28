-- Keep existing item IDs so purchased and placed wallpaper stays associated with its owner.
UPDATE furniture AS f
SET name = wallpaper.name, color = wallpaper.color
FROM (VALUES
  ('wall-basic', '기본 벽지', '#ffeed4'),
  ('wall-rose', '꽃무늬 벽지', '#f7d5cc'),
  ('wall-forest', '초록 벽지', '#d7e4c2'),
  ('wall-mint-wallpaper', '민트 벽지', '#cce7d8'),
  ('wall-purple', '보라 벽지', '#e4d7ee')
) AS wallpaper(id, name, color)
WHERE f.id = wallpaper.id;

INSERT INTO furniture (id, category, name, color, price, attendance_required) VALUES
  ('wall-rainbow', 'wall', '무지개 벽지', '#f6e4d6', 90, 0),
  ('wall-skyblue', 'wall', '하늘색 벽지', '#d5e8f4', 90, 0);
