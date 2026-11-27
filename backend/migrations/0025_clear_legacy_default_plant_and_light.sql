-- Clear legacy free items still sitting at their default position and size.
DELETE FROM room AS r
WHERE r.item_id IN ('plant-basic', 'light-basic')
  AND r.visible AND r.x = 0 AND r.y = 0 AND r.scale = 1
  AND NOT EXISTS (
    SELECT 1 FROM inventory AS i
    WHERE i.user_id = r.user_id AND i.item_id = r.item_id AND i.paid > 0
  );
