ALTER TABLE books
  DROP CONSTRAINT bookku_books_featured_slot_check,
  ADD CONSTRAINT books_featured_slot_check CHECK (featured_slot BETWEEN 1 AND 6);
