-- Basic furniture is owned implicitly. Keep its saved layout and let removed
-- replacements fall back to the default for their category.
DELETE FROM room WHERE item_id NOT IN (
  'shelf-basic', 'sofa-basic', 'table-basic', 'wall-basic', 'rug-basic',
  'decor-basic', 'awning-basic', 'signboard-basic', 'floor-basic'
);

-- Restart the collection so removed rewards can be earned again.
DELETE FROM furniture_concept_progress;

-- Balances subtract inventory.paid, so this also refunds purchases.
DELETE FROM inventory;
