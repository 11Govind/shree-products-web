-- Catalogue and settings exactly as published on https://shree-products.com
-- (checked 13 Dec 2026). No stock counts are invented: stock tracking starts
-- switched off, matching the site's current "in stock" flag.

INSERT INTO products (id, slug, name, short_name, short_description, description, ingredients, nothing_added, how_to_enjoy, storage_note, status, sort_order) VALUES
  ('prd_banana', 'dried-banana-sukeli', 'Dried Banana (Sukeli)', 'Banana',
   'Ripe banana, sliced into rounds and dried. Nothing added.',
   'Ripe banana, sliced into rounds and dried. Nothing added.',
   'Banana', 1,
   'Straight from the pack. It is also good chopped into curd, muesli or kheer.',
   'Six months from the date it was made. The manufacture and expiry dates are printed on every pack. Keep the pack closed, in a cool and dry place. Once it is opened, use it within 7 days.',
   'active', 1),
  ('prd_pineapple', 'dried-pineapple', 'Dried Pineapple', 'Pineapple',
   'Pineapple, cut into rings and dried with sugar and salt.',
   'Pineapple, cut into rings and dried with sugar and salt.',
   'Pineapple, sugar, salt', 0,
   'Straight from the pack. It is also good chopped into curd, muesli or kheer.',
   'Six months from the date it was made. The manufacture and expiry dates are printed on every pack. Keep the pack closed, in a cool and dry place. Once it is opened, use it within 7 days.',
   'active', 2),
  ('prd_papaya', 'dried-papaya', 'Dried Papaya', 'Papaya',
   'Papaya, cut into strips and dried with sugar.',
   'Papaya, cut into strips and dried with sugar.',
   'Papaya, sugar', 0,
   'Straight from the pack. It is also good chopped into curd, muesli or kheer.',
   'Six months from the date it was made. The manufacture and expiry dates are printed on every pack. Keep the pack closed, in a cool and dry place. Once it is opened, use it within 7 days.',
   'active', 3),
  ('prd_chikku', 'dried-chikku', 'Dried Chikku', 'Chikku',
   'Chikku, also called sapota, dried. Nothing added. Our newest fruit.',
   'Chikku, also called sapota, dried. Nothing added. Our newest fruit.',
   'Chikku', 1,
   'Straight from the pack. It is also good chopped into curd, muesli or kheer.',
   'Six months from the date it was made. The manufacture and expiry dates are printed on every pack. Keep the pack closed, in a cool and dry place. Once it is opened, use it within 7 days.',
   'active', 4),
  ('prd_mango', 'dried-mango', 'Dried Mango', 'Mango',
   'Dried mango. Seasonal: we make it when the fruit is in season.', '', '', 0, '', '', 'coming_soon', 10),
  ('prd_jackfruit', 'dried-jackfruit', 'Dried Jackfruit', 'Jackfruit',
   'Dried jackfruit. Seasonal, like the mango.', '', '', 0, '', '', 'coming_soon', 11),
  ('prd_pineapple_jam', 'pineapple-jam', 'Pineapple Jam', 'Pineapple jam',
   'Our first jam. Still being worked on.', '', '', 0, '', '', 'coming_soon', 12);

INSERT INTO variants (id, product_id, sku, pack_label, weight_g, price_paise) VALUES
  ('var_banana_100', 'prd_banana', 'banana-100g', '100 g', 100, 12000),
  ('var_pineapple_100', 'prd_pineapple', 'pineapple-100g', '100 g', 100, 16000),
  ('var_papaya_100', 'prd_papaya', 'papaya-100g', '100 g', 100, 15000),
  ('var_chikku_50', 'prd_chikku', 'chikku-50g', '50 g', 50, 10000);

INSERT INTO inventory (variant_id) VALUES
  ('var_banana_100'), ('var_pineapple_100'), ('var_papaya_100'), ('var_chikku_50');

INSERT INTO settings (key, value) VALUES
  ('delivery_fee_paise', '8000'),
  ('free_delivery_from_packs', '4'),
  ('whatsapp_number', '917899257995'),
  ('fssai_number', '21226166000007'),
  ('upi_id', ''),
  ('delivery_time_text', ''),
  ('returns_policy_text', '');
