-- Sécurité de l'argent (audit du 3 décembre 2026, points critiques 1 à 9).
--
-- 1. Retraits : uniquement vers le numéro donné à la vérification de la boutique, 3 par jour au plus,
--    refusés si la boutique ou le compte est suspendu. Un envoi au résultat inconnu (délai dépassé,
--    erreur FeexPay) n'est plus renvoyé automatiquement : il attend une vérification de l'équipe.
-- 2. Paiement reçu après l'annulation de la commande : la commande passe « à rembourser ».
-- 3. Litiges : le client signale un problème (commande confirmée ou en route), l'argent reste bloqué
--    jusqu'à la décision de l'équipe (libérer ou rembourser).
-- 4. Livraison confirmée automatiquement 7 jours après l'expédition, sauf litige ouvert.
-- 5. Remboursements : liste pour l'équipe, envoi Mobile Money au client (fonction feexpay « refund »).
-- 6. Stock : le vendeur envoie un écart (stock_base = ce qu'il avait), plus jamais une valeur qui écrase les ventes.

-- ---------------------------------------------------------------------------
-- 1. Retraits
-- ---------------------------------------------------------------------------
alter table public.seller_payouts add column needs_review boolean not null default false;

-- Plus de renvoi automatique d'un retrait à vérifier.
create or replace function public.claim_payout_attempt(p_payout_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with c as (
    update public.seller_payouts
       set attempts = attempts + 1, last_attempt_at = now()
     where id = p_payout_id
       and status = 'pending'
       and not needs_review
       and (last_attempt_at is null or last_attempt_at < now() - interval '2 minutes')
    returning 1
  )
  select exists (select 1 from c);
$$;

-- Résultat inconnu chez FeexPay : on n'envoie plus rien, l'équipe vérifie (l'argent reste réservé).
create or replace function public.flag_payout_review(p_payout_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.seller_payouts%rowtype;
begin
  update public.seller_payouts set needs_review = true, last_error = left(p_reason, 200)
   where id = p_payout_id and status = 'pending' and not needs_review
  returning * into v;
  if found then
    perform private.notify_admins('payout_review', 'Retrait à vérifier',
      format('%s FCFA vers %s : réponse de FeexPay inconnue (%s). Vérifiez avant de le renvoyer.',
             to_char(v.amount - v.fee, 'FM999G999G999'), v.phone, left(p_reason, 80)));
  end if;
end;
$$;
revoke execute on function public.flag_payout_review(uuid, text) from public, anon, authenticated;
grant execute on function public.flag_payout_review(uuid, text) to service_role;

-- Les 8 derniers chiffres suffisent à comparer deux écritures d'un même numéro (+225 07…, 07…).
create or replace function private.same_phone(a text, b text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(regexp_replace(coalesce(a, ''), '\D', '', 'g')) >= 8
     and right(regexp_replace(coalesce(a, ''), '\D', '', 'g'), 8) = right(regexp_replace(coalesce(b, ''), '\D', '', 'g'), 8);
$$;

create or replace function public.create_seller_payout(p_store_id uuid, p_user uuid, p_amount integer, p_fee integer, p_channel text, p_phone text, p_env text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store public.stores%rowtype;
  v_details public.seller_details%rowtype;
  v_available bigint;
  v_id uuid;
begin
  select * into v_store from public.stores s where s.id = p_store_id and s.owner_id = p_user for update;
  if not found then
    raise exception 'Boutique introuvable' using errcode = '42501';
  end if;
  if v_store.status <> 'verified' or exists (select 1 from private.suspended_users where user_id = p_user) then
    raise exception 'Retrait impossible : boutique suspendue ou non vérifiée.' using errcode = 'P0001';
  end if;
  select * into v_details from public.seller_details where store_id = p_store_id;
  if not (private.same_phone(p_phone, v_details.phone) or private.same_phone(p_phone, v_details.whatsapp)) then
    raise exception 'Retrait possible uniquement vers le numéro de la boutique.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.seller_payouts
       where store_id = p_store_id and created_at > now() - interval '24 hours' and status <> 'failed') >= 3 then
    raise exception 'Limite de 3 retraits par jour atteinte.' using errcode = 'P0001';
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

-- Le numéro de retrait et le pays (qui fixe le réseau de retrait) ne changent plus après la vérification.
create or replace function private.lock_verified_payout_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_table_name = 'seller_details' then
    if exists (select 1 from public.stores where id = new.store_id and status = 'verified')
       and (regexp_replace(coalesce(new.phone, ''), '\D', '', 'g') is distinct from regexp_replace(coalesce(old.phone, ''), '\D', '', 'g')
            or regexp_replace(coalesce(new.whatsapp, ''), '\D', '', 'g') is distinct from regexp_replace(coalesce(old.whatsapp, ''), '\D', '', 'g')) then
      raise exception 'Votre boutique est vérifiée : pour changer de numéro, contactez le support BoutiQ.' using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'stores' then
    if old.status = 'verified' and new.country is distinct from old.country then
      raise exception 'Votre boutique est vérifiée : pour changer de pays, contactez le support BoutiQ.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger seller_details_lock_verified before update on public.seller_details
  for each row execute function private.lock_verified_payout_identity();
create trigger stores_lock_verified_country before update of country on public.stores
  for each row execute function private.lock_verified_payout_identity();

-- Équipe : retraits à vérifier, puis décision (payé, échoué, renvoyer).
create or replace function public.admin_list_payouts_review()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'store', s.name, 'amount', p.amount, 'fee', p.fee, 'phone', p.phone, 'channel', p.channel,
      'env', p.environment, 'attempts', p.attempts, 'error', p.last_error, 'created_at', p.created_at) order by p.created_at)
    from public.seller_payouts p left join public.stores s on s.id = p.store_id
    where p.status = 'pending' and p.needs_review), '[]'::jsonb);
end;
$$;

create or replace function public.admin_resolve_payout(p_payout_id uuid, p_outcome text, p_ref text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ.' using errcode = '42501';
  end if;
  if p_outcome = 'retry' then
    update public.seller_payouts set needs_review = false, last_attempt_at = null
     where id = p_payout_id and status = 'pending' and needs_review;
  elsif p_outcome in ('paid', 'failed') then
    update public.seller_payouts set needs_review = false where id = p_payout_id and status = 'pending';
    perform public.settle_seller_payout(p_payout_id, p_outcome = 'paid', nullif(btrim(coalesce(p_ref, '')), ''),
      case when p_outcome = 'failed' then 'Vérifié par l’équipe : non envoyé' end);
  else
    raise exception 'Décision inconnue.' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Paiements du client
-- ---------------------------------------------------------------------------
-- Paiement confirmé alors que la commande a été annulée entre-temps : à rembourser (et l'équipe est prévenue).
create or replace function public.confirm_online_payment(p_payin_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payins%rowtype;
  o record;
  v_late integer;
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
  update public.orders
     set payment_status = 'refund_due', paid_at = now(), paid_env = v.environment
   where payin_id = p_payin_id and payment_status = 'awaiting' and status = 'cancelled';
  get diagnostics v_late = row_count;
  if v_late > 0 then
    perform private.notify_admins('refund_due', 'Remboursement à faire',
      format('Paiement de %s FCFA reçu pour une commande déjà annulée.', to_char(v.total, 'FM999G999G999')));
  end if;
end;
$$;

-- Paiement resté sans référence FeexPay (demande partie mais réponse perdue) : abandonné au bout de 2 h,
-- la commande est annulée et le stock rendu. Appelée par la tâche planifiée.
create or replace function public.expire_stale_payins()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_n integer := 0;
begin
  for v_id in select id from public.payins
               where status = 'pending' and provider_ref is null and created_at < now() - interval '2 hours' loop
    perform public.fail_online_payment(v_id, 'Paiement non abouti (aucune réponse de l’opérateur).');
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.expire_stale_payins() from public, anon, authenticated;
grant execute on function public.expire_stale_payins() to service_role;

-- ---------------------------------------------------------------------------
-- 3. Litiges et 4. confirmation automatique
-- ---------------------------------------------------------------------------
alter table public.orders
  add column dispute_opened_at timestamptz,
  add column dispute_reason text check (char_length(dispute_reason) <= 500),
  add column dispute_resolved_at timestamptz,
  add column dispute_resolution text check (char_length(dispute_resolution) <= 300);

create or replace function public.open_order_dispute(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.orders%rowtype;
  v_owner uuid;
begin
  select * into v from public.orders where id = p_order_id and buyer_id = (select auth.uid()) for update;
  if not found then
    raise exception 'Commande introuvable.' using errcode = '42501';
  end if;
  if v.status not in ('confirmed', 'shipped') then
    raise exception 'Vous pouvez signaler un problème sur une commande confirmée ou en route.' using errcode = 'P0001';
  end if;
  if v.dispute_opened_at is not null and v.dispute_resolved_at is null then
    raise exception 'Un problème est déjà signalé pour cette commande.' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Décrivez le problème en quelques mots.' using errcode = 'P0001';
  end if;
  update public.orders
     set dispute_opened_at = now(), dispute_reason = left(btrim(p_reason), 500),
         dispute_resolved_at = null, dispute_resolution = null
   where id = p_order_id;
  select owner_id into v_owner from public.stores where id = v.store_id;
  insert into public.notifications (user_id, kind, title, body, order_id)
  values (v_owner, 'order_dispute', 'Problème signalé sur une commande',
          'Le client a signalé un problème. L’équipe BoutiQ va vous contacter ; l’argent reste bloqué en attendant.', v.id);
  perform private.notify_admins('order_dispute', 'Litige ouvert',
    format('Commande de %s FCFA : %s', to_char(v.total, 'FM999G999G999'), left(btrim(p_reason), 120)));
end;
$$;
revoke execute on function public.open_order_dispute(uuid, text) from public, anon;
grant execute on function public.open_order_dispute(uuid, text) to authenticated;

-- Transitions de commande : l'équipe (admin) peut aussi trancher, et les changements automatiques
-- (tâche planifiée, décision de l'équipe) préviennent le client ET le vendeur.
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
  v_auto boolean := false;
begin
  if new.status = old.status then
    return new;
  end if;
  select owner_id into v_owner from public.stores where id = old.store_id;

  if v_uid is null then
    v_ok := true; -- back-office (service_role, tâche planifiée)
    v_auto := true;
  elsif private.is_admin() and v_uid is distinct from v_owner and v_uid is distinct from old.buyer_id then
    v_ok := true; -- décision de l'équipe sur un litige
    v_auto := true;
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
    -- Commande déjà payée en ligne : le client doit être remboursé (liste « À rembourser » de l'équipe).
    if old.payment_status = 'paid' then
      new.payment_status := 'refund_due';
    end if;
    -- Le code promo utilisé redevient disponible.
    if old.promo_code is not null then
      update public.promo_codes set used_count = greatest(used_count - 1, 0)
       where store_id = old.store_id and code = old.promo_code;
    end if;
  end if;

  if v_auto then
    -- Changement automatique ou décision de l'équipe : les deux parties sont prévenues.
    insert into public.notifications (user_id, kind, title, body, order_id)
    select uid, 'order_' || new.status, title, body, old.id
      from (values
        (old.buyer_id,
         case new.status when 'delivered' then 'Commande considérée comme reçue' when 'cancelled' then 'Commande annulée' else 'Commande mise à jour' end,
         case new.status
           when 'delivered' then 'La commande est marquée « Reçue ». Un problème ? Contactez le support BoutiQ.'
           when 'cancelled' then case when old.payment_status = 'paid' then 'La commande est annulée. Vous allez être remboursé sur votre Mobile Money.' else 'La commande est annulée.' end
           else '' end),
        (v_owner,
         case new.status when 'delivered' then 'Livraison confirmée' when 'cancelled' then 'Commande annulée' else 'Commande mise à jour' end,
         case new.status
           when 'delivered' then format('%s FCFA sont disponibles dans votre portefeuille.', to_char(old.total - old.commission, 'FM999G999G999'))
           when 'cancelled' then 'La commande est annulée par l’équipe BoutiQ.'
           else '' end)
      ) as t(uid, title, body)
     where uid is not null;
    return new;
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
      when 'shipped' then 'Le vendeur a expédié votre commande. Touchez « Reçu » à la livraison (sinon elle sera considérée reçue dans 7 jours).'
      when 'delivered' then format('Le client a confirmé la réception : %s FCFA vous seront versés.', to_char(old.total - old.commission, 'FM999G999G999'))
      when 'cancelled' then 'La commande a été annulée.'
      else ''
    end,
    old.id
  );
  return new;
end;
$$;

-- Commandes en route depuis 7 jours, sans problème signalé : considérées comme reçues.
create or replace function private.auto_release_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.orders
     set status = 'delivered'
   where status = 'shipped'
     and shipped_at < now() - interval '7 days'
     and (dispute_opened_at is null or dispute_resolved_at is not null);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function private.auto_release_orders() from public, anon, authenticated;

select cron.schedule('orders-auto-release', '17 * * * *', $$select private.auto_release_orders()$$);

-- Équipe : litiges ouverts et décision.
create or replace function public.admin_list_disputes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'store', s.name, 'total', o.total, 'status', o.status, 'payment_method', o.payment_method,
      'payment_status', o.payment_status, 'reason', o.dispute_reason, 'opened_at', o.dispute_opened_at,
      'buyer_name', o.delivery_name, 'buyer_phone', o.delivery_phone, 'seller_phone', d.phone) order by o.dispute_opened_at)
    from public.orders o
    left join public.stores s on s.id = o.store_id
    left join public.seller_details d on d.store_id = o.store_id
    where o.dispute_opened_at is not null and o.dispute_resolved_at is null), '[]'::jsonb);
end;
$$;

create or replace function public.admin_resolve_dispute(p_order_id uuid, p_decision text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.orders%rowtype;
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ.' using errcode = '42501';
  end if;
  select * into v from public.orders where id = p_order_id for update;
  if not found or v.dispute_opened_at is null or v.dispute_resolved_at is not null then
    raise exception 'Aucun litige ouvert sur cette commande.' using errcode = 'P0001';
  end if;
  update public.orders
     set dispute_resolved_at = now(),
         dispute_resolution = left(coalesce(nullif(btrim(p_note), ''), case p_decision when 'release' then 'Vendeur payé' else 'Client remboursé' end), 300)
   where id = p_order_id;
  if p_decision = 'release' then
    if v.status in ('confirmed', 'shipped') then
      update public.orders set status = 'delivered' where id = p_order_id;
    end if;
  elsif p_decision = 'refund' then
    if v.status <> 'cancelled' then
      update public.orders set status = 'cancelled' where id = p_order_id;
    end if;
  else
    raise exception 'Décision inconnue.' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Remboursements
-- ---------------------------------------------------------------------------
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid unique references public.orders (id) on delete set null,
  amount integer not null check (amount > 0),
  phone text not null,
  channel text not null,
  environment text not null check (environment in ('test', 'live')),
  status text not null default 'pending' check (status in ('pending', 'processing', 'paid', 'failed')),
  provider_ref text,
  failure_reason text,
  needs_review boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
alter table public.refunds enable row level security;
revoke all on table public.refunds from anon, authenticated;
create index refunds_status_idx on public.refunds (status) where status in ('pending', 'processing');

-- Admin ? (pour les fonctions serveur, qui n'ont pas la session de l'utilisateur)
create or replace function public.is_admin_user(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from private.admins where user_id = p_user) $$;
revoke execute on function public.is_admin_user(uuid) from public, anon, authenticated;
grant execute on function public.is_admin_user(uuid) to service_role;

create or replace function public.admin_list_refunds()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'order_id', o.id, 'store', s.name, 'total', o.total, 'buyer_name', o.delivery_name,
      'phone', p.phone, 'channel', p.channel, 'env', coalesce(o.paid_env, p.environment), 'cancelled_at', o.cancelled_at,
      'refund_status', r.status, 'refund_error', coalesce(r.failure_reason, case when r.needs_review then 'Réponse de FeexPay inconnue : vérifiez' end))
      order by o.cancelled_at)
    from public.orders o
    left join public.stores s on s.id = o.store_id
    left join public.payins p on p.id = o.payin_id
    left join public.refunds r on r.order_id = o.id
    where o.payment_status = 'refund_due'), '[]'::jsonb);
end;
$$;

-- Fonction feexpay (clé serveur) : crée le remboursement d'une commande à rembourser (un seul actif à la fois).
create or replace function public.create_refund(p_order_id uuid, p_admin uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payin public.payins%rowtype;
  v_refund public.refunds%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.payment_status <> 'refund_due' then
    raise exception 'not_refundable' using errcode = 'P0001';
  end if;
  select * into v_payin from public.payins where id = v_order.payin_id;
  if not found then
    raise exception 'no_payin' using errcode = 'P0001';
  end if;
  select * into v_refund from public.refunds where order_id = p_order_id;
  if found then
    if v_refund.status in ('pending', 'processing') or v_refund.status = 'paid' then
      raise exception 'refund_in_progress' using errcode = 'P0001';
    end if;
    -- Remboursement précédent échoué : on le relance.
    update public.refunds set status = 'pending', failure_reason = null, provider_ref = null, needs_review = false,
                              created_by = p_admin, created_at = now(), settled_at = null
     where id = v_refund.id returning * into v_refund;
  else
    insert into public.refunds (order_id, amount, phone, channel, environment, created_by)
    values (p_order_id, v_order.total, v_payin.phone, v_payin.channel, coalesce(v_order.paid_env, v_payin.environment), p_admin)
    returning * into v_refund;
  end if;
  return jsonb_build_object('id', v_refund.id, 'amount', v_refund.amount, 'phone', v_refund.phone,
                            'channel', v_refund.channel, 'env', v_refund.environment);
end;
$$;
revoke execute on function public.create_refund(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_refund(uuid, uuid) to service_role;

create or replace function public.settle_refund(p_refund_id uuid, p_status text, p_ref text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.refunds%rowtype;
  v_buyer uuid;
begin
  if p_status = 'review' then
    update public.refunds set needs_review = true, failure_reason = left(p_error, 200) where id = p_refund_id and status = 'pending';
    perform private.notify_admins('refund_review', 'Remboursement à vérifier',
      'Réponse de FeexPay inconnue pour un remboursement : vérifiez avant de le relancer.');
    return;
  end if;
  update public.refunds
     set status = p_status,
         provider_ref = coalesce(p_ref, provider_ref),
         failure_reason = case when p_status = 'failed' then left(p_error, 200) end,
         settled_at = case when p_status in ('paid', 'failed') then now() end
   where id = p_refund_id and status in ('pending', 'processing')
  returning * into v;
  if not found then
    return;
  end if;
  if p_status = 'paid' then
    update public.orders set payment_status = 'refunded' where id = v.order_id and payment_status = 'refund_due'
    returning buyer_id into v_buyer;
    if v_buyer is not null then
      insert into public.notifications (user_id, kind, title, body, order_id)
      values (v_buyer, 'refund_paid', 'Remboursement envoyé',
              format('%s FCFA ont été renvoyés sur votre Mobile Money.', to_char(v.amount, 'FM999G999G999')), v.order_id);
    end if;
  end if;
end;
$$;
revoke execute on function public.settle_refund(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.settle_refund(uuid, text, text, text) to service_role;

-- Remboursement fait à la main (hors application) : l'équipe le note.
create or replace function public.admin_mark_refunded(p_order_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payin public.payins%rowtype;
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ.' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id and payment_status = 'refund_due' for update;
  if not found then
    raise exception 'Cette commande n’est pas à rembourser.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.refunds where order_id = p_order_id and status in ('pending', 'processing') and not needs_review) then
    raise exception 'Un remboursement Mobile Money est déjà en cours.' using errcode = 'P0001';
  end if;
  select * into v_payin from public.payins where id = v_order.payin_id;
  insert into public.refunds (order_id, amount, phone, channel, environment, status, provider_ref, created_by, settled_at)
  values (p_order_id, v_order.total, coalesce(v_payin.phone, '-'), coalesce(v_payin.channel, 'manual'),
          coalesce(v_order.paid_env, 'live'), 'paid', left('manuel : ' || coalesce(btrim(p_note), ''), 120), (select auth.uid()), now())
  on conflict (order_id) do update set status = 'paid', provider_ref = excluded.provider_ref, needs_review = false, settled_at = now();
  update public.orders set payment_status = 'refunded' where id = p_order_id;
  insert into public.notifications (user_id, kind, title, body, order_id)
  select v_order.buyer_id, 'refund_paid', 'Remboursement effectué',
         format('%s FCFA vous ont été remboursés.', to_char(v_order.total, 'FM999G999G999')), p_order_id
   where v_order.buyer_id is not null;
end;
$$;

revoke execute on function public.admin_list_payouts_review() from public, anon;
revoke execute on function public.admin_resolve_payout(uuid, text, text) from public, anon;
revoke execute on function public.admin_list_disputes() from public, anon;
revoke execute on function public.admin_resolve_dispute(uuid, text, text) from public, anon;
revoke execute on function public.admin_list_refunds() from public, anon;
revoke execute on function public.admin_mark_refunded(uuid, text) from public, anon;
grant execute on function public.admin_list_payouts_review() to authenticated;
grant execute on function public.admin_resolve_payout(uuid, text, text) to authenticated;
grant execute on function public.admin_list_disputes() to authenticated;
grant execute on function public.admin_resolve_dispute(uuid, text, text) to authenticated;
grant execute on function public.admin_list_refunds() to authenticated;
grant execute on function public.admin_mark_refunded(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Stock : écarts plutôt que valeurs absolues
-- ---------------------------------------------------------------------------
alter table public.products
  add column stock_base integer,
  add column variants_base jsonb;
grant insert (stock_base, variants_base), update (stock_base, variants_base) on public.products to authenticated;

-- Le vendeur envoie son stock ET celui qu'il avait (stock_base / variants_base, relus après chaque envoi).
-- Le serveur applique l'écart au stock réel : les ventes faites entre-temps ne sont jamais effacées.
-- Sans base (ancienne version de l'app) : le stock du serveur est gardé tel quel.
create or replace function private.apply_stock_delta()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v jsonb;
  v_out jsonb := '[]'::jsonb;
  v_label text;
  v_old integer;
  v_base integer;
  v_new integer;
begin
  if tg_op = 'UPDATE' and current_user in ('anon', 'authenticated') then
    if jsonb_typeof(coalesce(new.variants, '[]'::jsonb)) = 'array' and jsonb_array_length(coalesce(new.variants, '[]'::jsonb)) > 0 then
      for v in select * from jsonb_array_elements(new.variants) loop
        v_label := v->>'label';
        v_old := (select (x->>'stock')::integer from jsonb_array_elements(coalesce(old.variants, '[]'::jsonb)) x where x->>'label' = v_label limit 1);
        v_new := coalesce((v->>'stock')::integer, 0);
        if v_old is null then
          v_out := v_out || jsonb_build_array(v); -- nouvelle option : stock indiqué par le vendeur
        else
          v_base := (select (x->>'stock')::integer from jsonb_array_elements(coalesce(new.variants_base, '[]'::jsonb)) x where x->>'label' = v_label limit 1);
          v_out := v_out || jsonb_build_array(jsonb_set(v, '{stock}',
                     to_jsonb(greatest(v_old + case when v_base is null then 0 else v_new - v_base end, 0))));
        end if;
      end loop;
      new.variants := v_out;
      new.stock := (select coalesce(sum((x->>'stock')::integer), 0) from jsonb_array_elements(v_out) x);
    else
      new.stock := greatest(old.stock + case when new.stock_base is null then 0 else new.stock - new.stock_base end, 0);
    end if;
  end if;
  new.stock_base := null;
  new.variants_base := null;
  return new;
end;
$$;
create trigger products_apply_stock_delta before insert or update on public.products
  for each row execute function private.apply_stock_delta();

revoke execute on function private.lock_verified_payout_identity() from public, anon, authenticated;
revoke execute on function private.apply_stock_delta() from public, anon, authenticated;
revoke execute on function private.same_phone(text, text) from public, anon, authenticated;
