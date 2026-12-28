-- 0013_category_names : noms de catégories en en / ln / sw (colonne jsonb categories.name = {"fr": …}).
-- Complète les lignes existantes SANS rien écraser : `valeurs_ci || name` donne la priorité à ce qui est déjà dans la
-- base (le français, et toute traduction modifiée par l'équipe). Rejouable : un second passage ne change rien.
-- Les lignes sont reconnues par leur slug ; un slug absent de la base est ignoré. Une langue absente de la liste
-- (traduction incertaine) n'est pas inventée : l'application retombe alors sur le français.
-- Les valeurs sont celles de CATEGORY_NAMES dans src/lib/data/seed.ts (un test vérifie qu'elles sont identiques).
update categories c
   set name = v.names::jsonb || c.name
  from (values
  ('femme', '{"en": "Women", "ln": "Basi", "sw": "Wanawake"}'),
  ('robes', '{"en": "Dresses", "ln": "Robes", "sw": "Magauni"}'),
  ('hauts', '{"en": "Tops"}'),
  ('pagnes', '{"en": "Pagnes and fabrics", "ln": "Pagnes mpe tissus", "sw": "Vitenge na vitambaa"}'),
  ('chaussures-f', '{"en": "Women''s shoes", "ln": "Masapato ya basi", "sw": "Viatu vya wanawake"}'),
  ('sacs', '{"en": "Bags", "ln": "Sacs", "sw": "Mikoba"}'),
  ('homme', '{"en": "Men", "ln": "Mibali", "sw": "Wanaume"}'),
  ('chemises', '{"en": "Shirts", "ln": "Chemises", "sw": "Mashati"}'),
  ('pantalons', '{"en": "Trousers", "ln": "Pantalons", "sw": "Suruali"}'),
  ('chaussures-h', '{"en": "Men''s shoes", "ln": "Masapato ya mibali", "sw": "Viatu vya wanaume"}'),
  ('enfant', '{"en": "Children", "ln": "Bana", "sw": "Watoto"}'),
  ('vetements-e', '{"en": "Children''s clothes", "ln": "Bilamba ya bana", "sw": "Nguo za watoto"}'),
  ('jouets', '{"en": "Toys", "ln": "Jouets", "sw": "Vitu vya kuchezea"}'),
  ('maison', '{"en": "Home", "ln": "Ndako", "sw": "Nyumba"}'),
  ('cuisine', '{"en": "Kitchen", "ln": "Cuisine", "sw": "Jikoni"}'),
  ('deco', '{"en": "Decor", "ln": "Décoration", "sw": "Mapambo"}'),
  ('electro', '{"en": "Electronics", "ln": "Électronique", "sw": "Vifaa vya elektroniki"}'),
  ('telephones', '{"en": "Phones and accessories", "ln": "Téléphones mpe accessoires", "sw": "Simu na vifaa vyake"}'),
  ('audio', '{"en": "Audio", "ln": "Audio", "sw": "Audio"}')
  ) as v(slug, names)
 where c.slug = v.slug
   and (v.names::jsonb || c.name) is distinct from c.name;
