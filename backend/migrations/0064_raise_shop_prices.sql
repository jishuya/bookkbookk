UPDATE furniture
SET price = price * 15
WHERE price > 0
  AND NOT shop_archived
  AND attendance_required = 0
  AND category NOT IN ('button', 'background', 'plant')
  AND id NOT IN ('light-antique-lantern', 'light-basic', 'light-star', 'light-wall', 'ornament-none');
