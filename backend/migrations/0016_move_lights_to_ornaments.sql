UPDATE furniture SET category = 'ornament' WHERE category = 'light';

INSERT INTO room (user_id, category, item_id)
SELECT user_id, 'ornament', item_id FROM room WHERE category = 'light'
ON CONFLICT (user_id, category) DO NOTHING;

DELETE FROM room WHERE category = 'light';
