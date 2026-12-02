-- Frais de livraison dans le total de la commande.
--
-- Une commande = une boutique = une livraison. Le serveur choisit, pour chaque produit, la zone
-- qui correspond à l'adresse : la ville exacte dans le pays de livraison, sinon « tout le pays ».
-- Frais de la commande = le plus élevé de ces prix ; délai = le plus long.
-- Si aucun produit n'a de zone, ou si un produit ne livre pas à cette adresse : livraison
-- « à convenir » (delivery_fee null, rien n'est ajouté).
-- total = articles (après code promo) + livraison ; la commission (5 %) porte sur les articles seuls,
-- la livraison revient entièrement au vendeur (il livre lui-même).

alter table public.orders
  add column delivery_fee integer check (delivery_fee is null or delivery_fee between 0 and 10000000),
  add column delivery_delay text;

-- Texte comparable : minuscules, sans accents ni espaces superflus.
create or replace function private.norm_place(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(translate(btrim(coalesce(p, '')),
    'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ’',
    'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY'''));
$$;

-- Zone qui s'applique : ville exacte du pays, sinon « tout le pays ». null si aucune.
create or replace function private.delivery_zone_for(p_zones jsonb, p_city text, p_country text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (select z from jsonb_array_elements(coalesce(p_zones, '[]'::jsonb)) z
      where upper(z->>'country') = upper(p_country)
        and nullif(z->>'city', '') is not null
        and private.norm_place(z->>'city') = private.norm_place(p_city)
      limit 1),
    (select z from jsonb_array_elements(coalesce(p_zones, '[]'::jsonb)) z
      where upper(z->>'country') = upper(p_country)
        and nullif(z->>'city', '') is null
      limit 1)
  );
$$;

create or replace function private.delay_days(p_delay text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_delay when 'same_day' then 0 when '1d' then 1 when '2d' then 2 when '3d' then 3
                      when '5d' then 5 when '1w' then 7 when '2w' then 14 else -1 end;
$$;

revoke execute on function private.norm_place(text) from public, anon, authenticated;
revoke execute on function private.delivery_zone_for(jsonb, text, text) from public, anon, authenticated;
revoke execute on function private.delay_days(text) from public, anon, authenticated;

create or replace function public.place_order(p_store_id uuid, p_items jsonb, p_delivery jsonb, p_payment payment_method DEFAULT 'cash_on_delivery'::payment_method, p_provider text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_promo_code text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_store public.stores%rowtype;
  v_order uuid;
  v_total integer := 0;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_price integer;
  v_variant jsonb;
  v_label text;
  v_size text;
  v_color text;
  v_image text;
  v_code text := nullif(upper(btrim(coalesce(p_promo_code, ''))), '');
  v_promo public.promo_codes%rowtype;
  v_discount integer := 0;
  -- Livraison
  v_city text := btrim(coalesce(p_delivery->>'city', ''));
  v_country text := upper(nullif(btrim(coalesce(p_delivery->>'country', '')), ''));
  v_zones jsonb;
  v_zone jsonb;
  v_has_zones boolean := false;
  v_unknown boolean := false;
  v_fee integer := 0;
  v_delay text;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  select * into v_store from public.stores where id = p_store_id;
  if not found or not v_store.sales_enabled then
    raise exception 'Cette boutique ne vend pas encore : elle attend sa vérification.' using errcode = 'P0001';
  end if;
  if v_store.owner_id = v_uid then
    raise exception 'Vous ne pouvez pas commander dans votre propre boutique.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'Panier vide.' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_delivery->>'name', ''))) < 2
     or char_length(regexp_replace(coalesce(p_delivery->>'phone', ''), '\D', '', 'g')) < 8
     or char_length(v_city) < 2 then
    raise exception 'Indiquez votre nom, votre téléphone et votre ville.' using errcode = 'P0001';
  end if;
  if p_payment = 'online' and not private.online_payment_country(v_store.country) then
    raise exception 'Le paiement en ligne n’est pas encore disponible pour cette boutique.' using errcode = 'P0001';
  end if;
  if p_payment = 'mobile_money' and coalesce(p_provider, '') not in ('wave', 'orange', 'mtn', 'moov') then
    raise exception 'Choisissez votre service Mobile Money.' using errcode = 'P0001';
  end if;

  insert into public.orders (buyer_id, store_id, total, status, delivery_name, delivery_phone, delivery_city,
                             delivery_address, payment_method, mobile_money_provider, note, payment_status)
  values (v_uid, p_store_id, 0, 'pending', left(btrim(p_delivery->>'name'), 80), left(p_delivery->>'phone', 30),
          left(v_city, 60), left(nullif(btrim(p_delivery->>'address'), ''), 160), p_payment,
          case when p_payment = 'mobile_money' then p_provider end, left(nullif(btrim(p_note), ''), 280),
          case when p_payment = 'online' then 'awaiting' else 'none' end)
  returning id into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 99 then
      raise exception 'Quantité invalide.' using errcode = 'P0001';
    end if;
    select * into v_product from public.products
      where id = (v_item->>'product_id')::uuid and store_id = p_store_id and status = 'published'
      for update;
    if not found then
      raise exception 'Un produit n’est plus disponible.' using errcode = 'P0001';
    end if;
    v_label := nullif(v_item->>'variant', '');
    v_size := nullif(v_item->>'size', '');
    if v_size is not null and not (v_size = any (v_product.sizes)) then
      raise exception 'Taille indisponible pour « % ».', v_product.name using errcode = 'P0001';
    end if;
    v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
    if v_color is not null and not (v_color = any (v_product.colors)) then
      raise exception 'Couleur indisponible pour « % ».', v_product.name using errcode = 'P0001';
    end if;

    if v_label is not null then
      select v into v_variant from jsonb_array_elements(v_product.variants) v where v->>'label' = v_label;
      if v_variant is null then
        raise exception 'Choix indisponible pour « % ».', v_product.name using errcode = 'P0001';
      end if;
      if coalesce((v_variant->>'stock')::integer, 0) < v_qty then
        raise exception 'Stock insuffisant pour « % ».', v_product.name using errcode = 'P0001';
      end if;
      v_price := (v_variant->>'price')::integer;
      update public.products
         set variants = (select jsonb_agg(case when x->>'label' = v_label
                                               then jsonb_set(x, '{stock}', to_jsonb((x->>'stock')::integer - v_qty))
                                               else x end)
                           from jsonb_array_elements(v_product.variants) x),
             stock = greatest(stock - v_qty, 0)
       where id = v_product.id;
    else
      if v_product.stock < v_qty then
        raise exception 'Stock insuffisant pour « % ».', v_product.name using errcode = 'P0001';
      end if;
      v_price := v_product.price;
      update public.products set stock = stock - v_qty where id = v_product.id;
    end if;

    -- Livraison de ce produit vers l'adresse (zones du vendeur).
    v_zones := coalesce(v_product.delivery_zones, '[]'::jsonb);
    if jsonb_array_length(v_zones) > 0 then
      v_has_zones := true;
      v_zone := case when v_country is null then null else private.delivery_zone_for(v_zones, v_city, v_country) end;
      if v_zone is null then
        v_unknown := true;
      else
        v_fee := greatest(v_fee, coalesce((v_zone->>'price')::integer, 0));
        if private.delay_days(v_zone->>'delay') > private.delay_days(v_delay) then
          v_delay := v_zone->>'delay';
        end if;
      end if;
    end if;

    select path into v_image from public.product_images where product_id = v_product.id order by position limit 1;
    insert into public.order_items (order_id, product_id, quantity, unit_price, product_name, variant, size, color, image_path)
    values (v_order, v_product.id, v_qty, v_price, v_product.name, v_label, v_size, v_color, v_image);
    v_total := v_total + v_price * v_qty;
  end loop;

  if v_code is not null then
    v_promo := private.promo_for(p_store_id, v_code, v_total);
    update public.promo_codes set used_count = used_count + 1
     where id = v_promo.id and (max_uses is null or used_count < max_uses);
    if not found then
      raise exception 'Ce code promo a atteint son nombre maximum d’utilisations.' using errcode = 'P0001';
    end if;
    v_discount := round(v_total * v_promo.percent / 100.0);
    v_total := v_total - v_discount;
  end if;

  -- Livraison connue pour tous les produits : ajoutée au total. Sinon : à convenir avec le vendeur.
  if not v_has_zones or v_unknown then
    v_fee := null;
    v_delay := null;
  end if;

  update public.orders
     set total = v_total + coalesce(v_fee, 0),
         discount = v_discount,
         promo_code = v_promo.code,
         commission = round(v_total * 0.05),
         delivery_fee = v_fee,
         delivery_delay = v_delay
   where id = v_order;

  if p_payment <> 'online' then
    insert into public.notifications (user_id, kind, title, body, order_id)
    values (v_store.owner_id, 'order_new', 'Nouvelle commande',
            format('%s FCFA · %s', to_char(v_total + coalesce(v_fee, 0), 'FM999G999G999'), left(btrim(p_delivery->>'name'), 40)), v_order);
  end if;
  return v_order;
end;
$function$;
