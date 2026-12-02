-- Livraison par produit : zones (pays, ville facultative) et prix.
-- Format : [{"country":"CI","city":"Abidjan","price":2000}, {"country":"CI","price":3500}]
-- (sans ville = tout le pays ; prix 0 = livraison gratuite). 30 zones au plus.
alter table public.products
  add column delivery_zones jsonb not null default '[]'::jsonb;

alter table public.products
  add constraint products_delivery_zones_check check (
    jsonb_typeof(delivery_zones) = 'array'
    and jsonb_array_length(delivery_zones) <= 30
    and octet_length(delivery_zones::text) <= 6000
  );
