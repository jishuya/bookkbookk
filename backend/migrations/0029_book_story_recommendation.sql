ALTER TABLE books
  ADD COLUMN story_recommendation text CHECK (char_length(story_recommendation) <= 240);
