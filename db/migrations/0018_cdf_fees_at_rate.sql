-- 0018_cdf_fees_at_rate : tarifs en francs alignés sur 1 $ = 2 350 FC (montants en centimes de franc).
-- Ne touche qu'aux anciennes valeurs par défaut : un tarif déjà changé par l'équipe est conservé. Base neuve : aucune ligne, le seed pose les bonnes valeurs.
-- Les commandes existantes gardent leurs montants.
update settings set value = jsonb_set(value, '{fixed_minor,CDF}', '117500') where key = 'buyer_protection' and value #> '{fixed_minor,CDF}' = '100000';
update settings set value = jsonb_set(value, '{min_minor,CDF}', '1175000') where key = 'payout_fee' and value #> '{min_minor,CDF}' = '1000000';
update settings set value = jsonb_set(value, '{sameCommune,CDF}', '470000') where key = 'shipping_grid' and value #> '{sameCommune,CDF}' = '500000';
update settings set value = jsonb_set(value, '{sameCity,CDF}', '940000') where key = 'shipping_grid' and value #> '{sameCity,CDF}' = '1000000';
update settings set value = jsonb_set(value, '{otherCity,CDF}', '2820000') where key = 'shipping_grid' and value #> '{otherCity,CDF}' = '3000000';
