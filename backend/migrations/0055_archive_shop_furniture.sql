ALTER TABLE furniture ADD COLUMN shop_archived boolean NOT NULL DEFAULT false;

UPDATE furniture SET shop_archived = true
WHERE category <> 'ornament'
  AND id NOT IN (
    'shelf-basic', 'sofa-basic', 'table-basic', 'wall-basic', 'rug-basic',
    'decor-basic', 'awning-basic', 'signboard-basic', 'floor-basic'
  );
