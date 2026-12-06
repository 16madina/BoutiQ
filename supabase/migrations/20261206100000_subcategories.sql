-- Sous-catégories : une liste par univers (gérée par la modération), et un choix facultatif
-- par produit. Les vendeurs ne créent pas de sous-catégories : ils choisissent dans la liste.

create table public.subcategories (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  category text not null check (category in ('mode', 'electronique', 'maison', 'beaute', 'alimentation', 'sport')),
  name text not null check (char_length(btrim(name)) between 2 and 32),
  position smallint not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index subcategories_category_idx on public.subcategories (category, position);

alter table public.subcategories enable row level security;
create policy "subcategories: lecture par tous" on public.subcategories for select using (true);
create policy "subcategories: ajout par la modération" on public.subcategories for insert with check (private.is_admin());
create policy "subcategories: modification par la modération" on public.subcategories for update using (private.is_admin()) with check (private.is_admin());
create policy "subcategories: suppression par la modération" on public.subcategories for delete using (private.is_admin());

-- Produit → sous-catégorie (facultatif). Supprimer une sous-catégorie la retire des produits.
alter table public.products add column subcategory text references public.subcategories (id) on delete set null;
create index products_subcategory_idx on public.products (subcategory) where subcategory is not null;

-- Une sous-catégorie doit appartenir à l'univers du produit (sinon elle est retirée :
-- par exemple quand le vendeur change la catégorie du produit).
create or replace function private.check_product_subcategory()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.subcategory is not null and not exists (
    select 1 from public.subcategories s where s.id = new.subcategory and s.category = new.category
  ) then
    new.subcategory := null;
  end if;
  return new;
end;
$$;

create trigger products_check_subcategory
  before insert or update of subcategory, category on public.products
  for each row execute function private.check_product_subcategory();

-- Liste de départ (modifiable ensuite par la modération).
insert into public.subcategories (id, category, name, position) values
  ('mode-femme', 'mode', 'Femme', 0),
  ('mode-homme', 'mode', 'Homme', 1),
  ('mode-pagnes', 'mode', 'Pagnes et tissus', 2),
  ('mode-chaussures', 'mode', 'Chaussures', 3),
  ('mode-sacs', 'mode', 'Sacs', 4),
  ('mode-bijoux', 'mode', 'Bijoux et accessoires', 5),
  ('beaute-cheveux', 'beaute', 'Cheveux et perruques', 0),
  ('beaute-soins-corps', 'beaute', 'Soins du corps', 1),
  ('beaute-soins-visage', 'beaute', 'Soins du visage', 2),
  ('beaute-maquillage', 'beaute', 'Maquillage', 3),
  ('beaute-parfums', 'beaute', 'Parfums', 4),
  ('electronique-telephones', 'electronique', 'Téléphones', 0),
  ('electronique-audio', 'electronique', 'Audio', 1),
  ('electronique-informatique', 'electronique', 'Informatique', 2),
  ('electronique-montres', 'electronique', 'Montres connectées', 3),
  ('electronique-accessoires', 'electronique', 'Accessoires', 4),
  ('maison-mobilier', 'maison', 'Mobilier', 0),
  ('maison-decoration', 'maison', 'Décoration', 1),
  ('maison-eclairage', 'maison', 'Éclairage', 2),
  ('maison-cuisine', 'maison', 'Cuisine', 3),
  ('maison-linge', 'maison', 'Linge de maison', 4),
  ('alimentation-fruits-legumes', 'alimentation', 'Fruits et légumes', 0),
  ('alimentation-epicerie', 'alimentation', 'Épicerie', 1),
  ('alimentation-boissons', 'alimentation', 'Boissons', 2),
  ('alimentation-terroir', 'alimentation', 'Produits du terroir', 3),
  ('sport-chaussures', 'sport', 'Chaussures de sport', 0),
  ('sport-vetements', 'sport', 'Vêtements de sport', 1),
  ('sport-equipement', 'sport', 'Équipement', 2);
