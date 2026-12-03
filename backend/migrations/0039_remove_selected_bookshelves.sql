DO $$
DECLARE
  removed_shelves CONSTANT text[] := ARRAY[
    'shelf-cherry-bistro',
    'shelf-fuchsia-dragon',
    'shelf-lime-caterpillar',
    'shelf-silver-robot',
    'shelf-tangerine-fox'
  ];
BEGIN
  UPDATE room
  SET item_id = 'shelf-basic'
  WHERE item_id = ANY(removed_shelves);

  -- Coin balances are calculated from remaining inventory purchases.
  DELETE FROM inventory WHERE item_id = ANY(removed_shelves);
  DELETE FROM furniture WHERE id = ANY(removed_shelves);
END $$;
