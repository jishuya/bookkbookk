UPDATE furniture SET shop_archived = false WHERE id IN (
  'shelf-frog-pond', 'shelf-cloud-parade', 'shelf-swan-silver-lake',
  'shelf-purple', 'shelf-bremen-puppet-theatre', 'shelf-slate-industrial',
  'shelf-star-pajama',
  'sofa-rapunzel-flower-tower', 'sofa-swan-silver-lake', 'sofa-alice-tea-party',
  'sofa-purple', 'sofa-mint', 'sofa-mermaid-coral-palace',
  'sofa-gingerbread-cottage',
  'table-honey', 'table-classic', 'table-swan-silver-lake',
  'table-bremen-puppet-theatre', 'table-purple', 'table-mint-table',
  'table-rapunzel-flower-tower',
  'wall-moon-cafe', 'wall-star-cafe', 'wall-mint-wallpaper',
  'wall-rose-cafe', 'wall-forest', 'wall-forest-cafe',
  'rug-swan-silver-lake', 'rug-purple', 'rug-rapunzel-flower-tower',
  'decor-yellow-bear', 'decor-squirrel', 'decor-mint-bear',
  'decor-purple-cat', 'decor-green-bear', 'decor-pink-checkered',
  'awning-rapunzel-flower-tower', 'awning-purple', 'awning-pink',
  'awning-mint-awning', 'awning-bremen-puppet-theatre', 'awning-swan-silver-lake',
  'awning-alice-tea-party', 'awning-green',
  'signboard-swan-silver-lake', 'signboard-green', 'signboard-purple',
  'signboard-bremen-puppet-theatre', 'signboard-mint-signboard', 'signboard-alice-tea-party',
  'floor-bremen-puppet-theatre', 'floor-rapunzel-flower-tower'
);

-- Keep inventory grants from the former attendance reward.
UPDATE furniture SET price = 180, attendance_required = 0 WHERE id = 'shelf-purple';
