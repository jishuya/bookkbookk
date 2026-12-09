UPDATE furniture AS item
SET name = renamed.name
FROM (VALUES
  ('decor-basic', '기본 곰돌이'),
  ('decor-green-bear', '초록 곰돌이'),
  ('decor-mint-bear', '민크 곰돌이'),
  ('decor-pink-checkered', '분홍 체크 곰돌이'),
  ('decor-yellow-bear', '노랑 곰돌이'),
  ('decor-squirrel', '숲속 다람쥐')
) AS renamed(id, name)
WHERE item.id = renamed.id;
