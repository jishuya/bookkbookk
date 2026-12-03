-- Keep the item ID so existing purchases and their coin costs stay intact.
UPDATE furniture
SET category = 'rug', name = '숲빛 초록 러그'
WHERE id = 'sofa-forest';

-- Carry over its placement only when the user has no saved rug placement.
UPDATE room AS misplaced
SET category = 'rug'
WHERE misplaced.category = 'sofa' AND misplaced.item_id = 'sofa-forest'
  AND NOT EXISTS (
    SELECT 1 FROM room AS rug
    WHERE rug.user_id = misplaced.user_id AND rug.category = 'rug'
  );

DELETE FROM room
WHERE category = 'sofa' AND item_id = 'sofa-forest';
