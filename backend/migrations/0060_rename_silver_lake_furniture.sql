UPDATE furniture
SET name = substr(name, char_length('미운 오리 새끼의 ') + 1)
WHERE name LIKE '미운 오리 새끼의 %';
