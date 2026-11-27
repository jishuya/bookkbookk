INSERT INTO inventory (user_id, item_id, paid)
SELECT user_id, item_id, 0 FROM room
WHERE visible AND item_id IN ('plant-basic', 'light-basic')
ON CONFLICT (user_id, item_id) DO NOTHING;

UPDATE furniture SET price = 60 WHERE id IN ('plant-basic', 'light-basic');
