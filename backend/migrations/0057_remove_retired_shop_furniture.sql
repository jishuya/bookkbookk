DO $$
DECLARE
  retired_items text[];
BEGIN
  SELECT ARRAY(
    SELECT id FROM furniture
    WHERE shop_archived
      AND category <> 'ornament'
      AND id NOT IN ('background-home', 'button-home')
  ) INTO retired_items;

  -- A missing room placement uses the cafe default for that category.
  DELETE FROM room WHERE item_id = ANY(retired_items);
  -- Removing a purchase restores the coins spent on it.
  DELETE FROM inventory WHERE item_id = ANY(retired_items);
  DELETE FROM furniture WHERE id = ANY(retired_items);
END $$;
