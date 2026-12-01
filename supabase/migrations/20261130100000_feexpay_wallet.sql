-- =============================================================================
-- Paiement en ligne (FeexPay), portefeuille des vendeurs, retraits, notifications push
--
--  * Le client paie à la commande (Mobile Money). L'argent arrive sur le compte FeexPay de
--    BoutiQ. La commande passe « payée » et le vendeur est alors prévenu.
--  * Portefeuille du vendeur : « en attente » tant que la commande n'est pas reçue par le client,
--    puis « disponible » (montant moins la commission). Calculé à partir des commandes et des
--    retraits : aucune somme ne peut être modifiée à la main par l'application.
--  * Retrait : le vendeur demande un montant ; la base vérifie le solde et le bloque, puis le
--    serveur (fonction feexpay) l'envoie sur son Mobile Money.
--  * Mode test et mode réel séparés (environment) : de l'argent de test ne se retire jamais en vrai.
--  * Toutes les écritures passent par des fonctions réservées au serveur (service_role).
--  * Notifications push : chaque notification enregistrée part aussi sur le téléphone (Expo).
-- =============================================================================

-- Pays où le paiement en ligne est ouvert (réseaux FeexPay branchés dans la fonction feexpay).
create or replace function private.online_payment_country(p_country text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(lower(btrim(p_country)), '') in ('côte d''ivoire', 'cote d''ivoire', 'ci');
$$;
grant execute on function private.online_payment_country(text) to anon, authenticated;

alter table public.orders
  add column payment_status text not null default 'none'
    check (payment_status in ('none', 'awaiting', 'paid', 'refund_due', 'refunded')),
  add column paid_at timestamptz,
  add column paid_env text check (paid_env in ('test', 'live')),
  add column payin_id uuid;

-- Paiements des clients.
create table public.payins (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid references auth.users (id) on delete set null,
  total integer not null check (total > 0),
  channel text not null,
  phone text not null,
  environment text not null check (environment in ('test', 'live')),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  provider_ref text,
  payment_url text,
  failure_reason text,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index payins_buyer_idx on public.payins (buyer_id, created_at desc);
create unique index payins_ref_idx on public.payins (provider_ref) where provider_ref is not null;
alter table public.orders add constraint orders_payin_id_fkey foreign key (payin_id) references public.payins (id) on delete set null;
create index orders_payin_idx on public.orders (payin_id);

alter table public.payins enable row level security;
create policy "payins: lecture des siens" on public.payins for select to authenticated using (buyer_id = (select auth.uid()));
revoke all on table public.payins from anon, authenticated;
grant select on table public.payins to authenticated;

-- Retraits des vendeurs.
create table public.seller_payouts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete restrict,
  requested_by uuid references auth.users (id) on delete set null,
  amount integer not null check (amount >= 100),
  fee integer not null default 0 check (fee >= 0),
  channel text not null,
  phone text not null,
  environment text not null check (environment in ('test', 'live')),
  status text not null default 'pending' check (status in ('pending', 'processing', 'paid', 'failed')),
  provider_ref text,
  failure_reason text,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index seller_payouts_store_idx on public.seller_payouts (store_id, created_at desc);

alter table public.seller_payouts enable row level security;
create policy "seller_payouts: lecture par la boutique" on public.seller_payouts
  for select to authenticated using (private.is_store_owner(store_id) or private.is_admin());
revoke all on table public.seller_payouts from anon, authenticated;
grant select on table public.seller_payouts to authenticated;

-- Solde d'une boutique pour un mode (test ou réel). Pas de verrou : lecture seule.
create or replace function private.wallet_amounts(p_store_id uuid, p_env text)
returns table (pending bigint, earned bigint, withdrawn bigint, in_progress bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(o.total - o.commission) filter (where o.status in ('pending', 'confirmed', 'shipped')), 0),
    coalesce(sum(o.total - o.commission) filter (where o.status = 'delivered'), 0),
    (select coalesce(sum(p.amount), 0) from public.seller_payouts p where p.store_id = p_store_id and p.environment = p_env and p.status = 'paid'),
    (select coalesce(sum(p.amount), 0) from public.seller_payouts p where p.store_id = p_store_id and p.environment = p_env and p.status in ('pending', 'processing'))
  from public.orders o
  where o.store_id = p_store_id and o.payment_status = 'paid' and o.paid_env = p_env;
$$;
revoke execute on function private.wallet_amounts(uuid, text) from public, anon, authenticated;

-- Portefeuille, pour la boutique (ou l'équipe).
create or replace function public.seller_wallet(p_store_id uuid, p_env text default 'live')
returns table (pending bigint, available bigint, withdrawn bigint, in_progress bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.is_store_owner(p_store_id) or private.is_admin()) then
    raise exception 'Réservé à la boutique' using errcode = '42501';
  end if;
  return query
    select w.pending, w.earned - w.withdrawn - w.in_progress, w.withdrawn, w.in_progress
      from private.wallet_amounts(p_store_id, p_env) w;
end;
$$;
revoke execute on function public.seller_wallet(uuid, text) from public, anon;
grant execute on function public.seller_wallet(uuid, text) to authenticated;

-- Serveur : crée un retrait après avoir vérifié le solde (verrou sur la boutique : pas de double retrait).
create or replace function public.create_seller_payout(p_store_id uuid, p_user uuid, p_amount integer, p_fee integer, p_channel text, p_phone text, p_env text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_available bigint;
  v_id uuid;
begin
  perform 1 from public.stores s where s.id = p_store_id and s.owner_id = p_user for update;
  if not found then
    raise exception 'Boutique introuvable' using errcode = '42501';
  end if;
  select w.earned - w.withdrawn - w.in_progress into v_available from private.wallet_amounts(p_store_id, p_env) w;
  if p_amount < 100 then
    raise exception 'Le retrait minimum est de 100 FCFA.' using errcode = 'P0001';
  end if;
  if p_amount > coalesce(v_available, 0) then
    raise exception 'Solde insuffisant.' using errcode = 'P0001';
  end if;
  insert into public.seller_payouts (store_id, requested_by, amount, fee, channel, phone, environment)
  values (p_store_id, p_user, p_amount, greatest(p_fee, 0), p_channel, p_phone, p_env)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.settle_seller_payout(p_payout_id uuid, p_ok boolean, p_ref text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.seller_payouts%rowtype;
  v_owner uuid;
begin
  update public.seller_payouts
     set status = case when p_ok then 'paid' else 'failed' end,
         provider_ref = coalesce(p_ref, provider_ref),
         failure_reason = case when p_ok then null else left(p_error, 200) end,
         settled_at = now()
   where id = p_payout_id and status in ('pending', 'processing')
  returning * into v;
  if not found then
    return;
  end if;
  select owner_id into v_owner from public.stores where id = v.store_id;
  insert into public.notifications (user_id, kind, title, body, store_id)
  values (
    v_owner,
    case when p_ok then 'payout_paid' else 'payout_failed' end,
    case when p_ok then 'Retrait envoyé' else 'Retrait échoué' end,
    case when p_ok then format('%s FCFA envoyés sur votre Mobile Money.', to_char(v.amount - v.fee, 'FM999G999G999'))
         else 'Le retrait n’a pas pu être envoyé. Le montant est revenu dans votre portefeuille.' end,
    v.store_id
  );
end;
$$;

create or replace function public.mark_seller_payout_processing(p_payout_id uuid, p_ref text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.seller_payouts set status = 'processing', provider_ref = p_ref where id = p_payout_id and status = 'pending';
$$;

-- Serveur : paiement reçu → commandes payées, vendeurs prévenus.
create or replace function public.confirm_online_payment(p_payin_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payins%rowtype;
  o record;
begin
  update public.payins set status = 'succeeded', settled_at = now()
   where id = p_payin_id and status = 'pending'
  returning * into v;
  if not found then
    return;
  end if;
  for o in
    update public.orders
       set payment_status = 'paid', paid_at = now(), paid_env = v.environment
     where payin_id = p_payin_id and payment_status = 'awaiting' and status = 'pending'
    returning id, store_id, total, delivery_name
  loop
    insert into public.notifications (user_id, kind, title, body, order_id)
    select s.owner_id, 'order_new', 'Nouvelle commande payée',
           format('%s FCFA · %s', to_char(o.total, 'FM999G999G999'), left(btrim(coalesce(o.delivery_name, 'Client')), 40)), o.id
      from public.stores s where s.id = o.store_id;
  end loop;
end;
$$;

-- Serveur : paiement refusé → commandes annulées (le stock est rendu par le déclencheur).
create or replace function public.fail_online_payment(p_payin_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payins set status = 'failed', failure_reason = left(p_reason, 200), settled_at = now()
   where id = p_payin_id and status = 'pending';
  if not found then
    return;
  end if;
  update public.orders set status = 'cancelled'
   where payin_id = p_payin_id and payment_status = 'awaiting' and status = 'pending';
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_seller_payout(uuid, uuid, integer, integer, text, text, text)',
    'public.settle_seller_payout(uuid, boolean, text, text)',
    'public.mark_seller_payout_processing(uuid, text)',
    'public.confirm_online_payment(uuid)',
    'public.fail_online_payment(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Réglages des paiements (modifiables par l'équipe sans nouvelle version).
insert into public.app_config (key, value)
values ('payments', '{"live_enabled": false, "payout_fee_rate": 0.015}')
on conflict (key) do nothing;

-- ------------------------------------------------------------ place_order
create or replace function public.place_order(
  p_store_id uuid,
  p_items jsonb,
  p_delivery jsonb,
  p_payment public.payment_method default 'cash_on_delivery',
  p_provider text default null,
  p_note text default null,
  p_promo_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
     or char_length(btrim(coalesce(p_delivery->>'city', ''))) < 2 then
    raise exception 'Indiquez votre nom, votre téléphone et votre ville.' using errcode = 'P0001';
  end if;
  -- Paiement en ligne : seulement avec une boutique qui peut encaisser (pays couvert par FeexPay).
  if p_payment = 'online' and not private.online_payment_country(v_store.country) then
    raise exception 'Le paiement en ligne n’est pas encore disponible pour cette boutique.' using errcode = 'P0001';
  end if;
  if p_payment = 'mobile_money' and coalesce(p_provider, '') not in ('wave', 'orange', 'mtn', 'moov') then
    raise exception 'Choisissez votre service Mobile Money.' using errcode = 'P0001';
  end if;

  insert into public.orders (buyer_id, store_id, total, status, delivery_name, delivery_phone, delivery_city,
                             delivery_address, payment_method, mobile_money_provider, note, payment_status)
  values (v_uid, p_store_id, 0, 'pending', left(btrim(p_delivery->>'name'), 80), left(p_delivery->>'phone', 30),
          left(btrim(p_delivery->>'city'), 60), left(nullif(btrim(p_delivery->>'address'), ''), 160), p_payment,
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

    select path into v_image from public.product_images where product_id = v_product.id order by position limit 1;
    insert into public.order_items (order_id, product_id, quantity, unit_price, product_name, variant, size, color, image_path)
    values (v_order, v_product.id, v_qty, v_price, v_product.name, v_label, v_size, v_color, v_image);
    v_total := v_total + v_price * v_qty;
  end loop;

  -- Code promo : vérifié ici (jamais sur le téléphone), puis compté comme utilisé.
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

  update public.orders
     set total = v_total, discount = v_discount, promo_code = v_promo.code, commission = round(v_total * 0.05)
   where id = v_order;

  -- Paiement en ligne : le vendeur n'est prévenu qu'une fois le paiement reçu (confirm_online_payment).
  if p_payment <> 'online' then
    insert into public.notifications (user_id, kind, title, body, order_id)
    values (v_store.owner_id, 'order_new', 'Nouvelle commande',
            format('%s FCFA · %s', to_char(v_total, 'FM999G999G999'), left(btrim(p_delivery->>'name'), 40)), v_order);
  end if;
  return v_order;
end;
$$;

revoke execute on function public.place_order(uuid, jsonb, jsonb, public.payment_method, text, text, text) from public, anon;
grant execute on function public.place_order(uuid, jsonb, jsonb, public.payment_method, text, text, text) to authenticated;

-- ------------------------------------------------- cycle de la commande
create or replace function private.order_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
  v_ok boolean := false;
  v_item record;
begin
  if new.status = old.status then
    return new;
  end if;
  select owner_id into v_owner from public.stores where id = old.store_id;

  if v_uid is null then
    v_ok := true; -- back-office (service_role)
  elsif v_uid = v_owner then
    v_ok := (old.status = 'pending' and new.status in ('confirmed', 'cancelled'))
         or (old.status = 'confirmed' and new.status in ('shipped', 'cancelled'));
  elsif v_uid = old.buyer_id then
    v_ok := (old.status = 'pending' and new.status = 'cancelled')
         or (old.status = 'shipped' and new.status = 'delivered');
  end if;
  if not v_ok then
    raise exception 'Changement de statut impossible.' using errcode = '42501';
  end if;
  -- Paiement en ligne pas encore reçu : le vendeur ne prépare pas la commande.
  if old.payment_method = 'online' and old.payment_status <> 'paid' and new.status in ('confirmed', 'shipped', 'delivered') then
    raise exception 'Cette commande n’est pas encore payée.' using errcode = 'P0001';
  end if;

  case new.status
    when 'confirmed' then new.confirmed_at := now();
    when 'shipped' then new.shipped_at := now();
    when 'delivered' then new.delivered_at := now();
    when 'cancelled' then new.cancelled_at := now();
    else null;
  end case;

  -- Annulation : le stock réservé est rendu.
  if new.status = 'cancelled' then
    for v_item in select product_id, quantity, variant from public.order_items where order_id = old.id and product_id is not null loop
      if v_item.variant is not null then
        update public.products
           set variants = (select jsonb_agg(case when x->>'label' = v_item.variant
                                                 then jsonb_set(x, '{stock}', to_jsonb((x->>'stock')::integer + v_item.quantity))
                                                 else x end)
                             from jsonb_array_elements(variants) x),
               stock = stock + v_item.quantity
         where id = v_item.product_id;
      else
        update public.products set stock = stock + v_item.quantity where id = v_item.product_id;
      end if;
    end loop;
    -- Commande déjà payée en ligne : le client doit être remboursé (traité par l'équipe).
    if old.payment_status = 'paid' then
      new.payment_status := 'refund_due';
    end if;
    -- Le code promo utilisé redevient disponible.
    if old.promo_code is not null then
      update public.promo_codes set used_count = greatest(used_count - 1, 0)
       where store_id = old.store_id and code = old.promo_code;
    end if;
  end if;

  -- Notification à l'autre partie.
  insert into public.notifications (user_id, kind, title, body, order_id)
  values (
    case when v_uid = old.buyer_id then v_owner else old.buyer_id end,
    'order_' || new.status,
    case new.status
      when 'confirmed' then 'Commande confirmée'
      when 'shipped' then 'Commande en route'
      when 'delivered' then 'Commande reçue par le client'
      when 'cancelled' then 'Commande annulée'
      else 'Commande mise à jour'
    end,
    case new.status
      when 'confirmed' then 'Le vendeur prépare votre commande.'
      when 'shipped' then 'Le vendeur a expédié votre commande. Touchez « Reçu » à la livraison.'
      when 'delivered' then format('Le client a confirmé la réception : %s FCFA vous seront versés.', to_char(old.total - old.commission, 'FM999G999G999'))
      when 'cancelled' then 'La commande a été annulée.'
      else ''
    end,
    old.id
  );
  return new;
end;
$$;


-- ------------------------------------------------------ notifications push
create table public.push_tokens (
  token text primary key check (char_length(token) between 10 and 300),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
create policy "push_tokens: les siens" on public.push_tokens for select to authenticated using (user_id = (select auth.uid()));
revoke all on table public.push_tokens from anon, authenticated;
grant select on table public.push_tokens to authenticated;

-- Le téléphone enregistre son jeton de notifications pour le compte connecté.
create or replace function public.register_push_token(p_token text, p_platform text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  insert into public.push_tokens (token, user_id, platform)
  values (btrim(p_token), (select auth.uid()), left(p_platform, 20))
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;
create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = btrim(p_token) and user_id = (select auth.uid());
$$;
revoke execute on function public.register_push_token(text, text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;

create extension if not exists pg_net with schema extensions;

-- Chaque notification enregistrée est aussi envoyée sur les téléphones du compte (service Expo).
create or replace function private.send_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', new.title,
           'body', new.body,
           'sound', 'default',
           'data', jsonb_build_object('kind', new.kind, 'order_id', new.order_id, 'product_id', new.product_id, 'store_id', new.store_id)))
    into v_messages
    from public.push_tokens t
   where t.user_id = new.user_id;
  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
  return new;
exception when others then
  -- Une notification push qui échoue ne doit jamais bloquer l'action (commande, message…).
  return new;
end;
$$;
revoke execute on function private.send_push() from public, anon, authenticated;

create trigger notifications_send_push after insert on public.notifications
  for each row execute function private.send_push();
