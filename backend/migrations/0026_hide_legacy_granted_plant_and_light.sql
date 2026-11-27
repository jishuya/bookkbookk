-- Older clients could save these free items without an inventory entry.
-- Hide legacy placements while preserving their saved position and scale.
UPDATE room AS r
SET visible = false
WHERE r.item_id IN ('plant-basic', 'light-basic')
  AND r.visible
  AND NOT EXISTS (
    SELECT 1 FROM inventory AS i
    WHERE i.user_id = r.user_id AND i.item_id = r.item_id AND i.paid > 0
  );
