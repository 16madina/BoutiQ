-- Espace Administrateur : utilisateurs et notifications push à tous.
--
--   - admin_dashboard()        : chiffres clés (comptes, boutiques, commandes, signalements) ;
--   - admin_list_users()       : liste des comptes (hors visiteurs anonymes), recherche et filtres ;
--   - admin_user_action()      : message de l'équipe, avertissement, bannir / débannir ;
--   - admin_audience_count()   : combien de comptes recevront un envoi ;
--   - admin_broadcast()        : notification (dans l'app + push) à tout un public ;
--   - admin_list_broadcasts()  : historique des envois.
--
-- Tout est réservé aux comptes de private.admins (vérifié ici, côté serveur). Les messages et
-- avertissements passent par public.notifications : ils apparaissent dans l'app et partent
-- en push (trigger notifications_send_push). Chaque action est tracée dans moderation_actions.

-- ------------------------------------------------------------ Traçabilité
alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (
  action = any (array[
    'hide_message', 'restore_message', 'suspend_store', 'restore_store', 'suspend_user', 'unsuspend_user',
    'message_user', 'warn_user', 'ban_user', 'unban_user'
  ])
);

-- Historique des envois groupés (lecture : administrateurs).
create table public.admin_broadcasts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  admin_id uuid references auth.users (id) on delete set null,
  audience text not null,
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 500),
  recipients integer not null default 0
);
alter table public.admin_broadcasts enable row level security;
create policy "admin_broadcasts: lecture administrateurs" on public.admin_broadcasts
  for select to authenticated using ((select private.is_admin()));
revoke all on table public.admin_broadcasts from anon, authenticated;
grant select on table public.admin_broadcasts to authenticated;

-- ------------------------------------------------------------ Public d'un envoi
-- all : tous les comptes ; unconfirmed : e-mail pas encore confirmé ; buyers : sans boutique ;
-- sellers : avec boutique ; sellers_no_products : boutique sans produit en vente ;
-- inactive : pas de connexion depuis 30 jours. Les comptes bannis sont toujours exclus.
create or replace function private.admin_audience(p_audience text)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where not coalesce(u.is_anonymous, false)
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until < now())
    and case p_audience
      when 'all' then true
      when 'unconfirmed' then u.email is not null and u.email_confirmed_at is null
      when 'buyers' then not exists (select 1 from public.stores s where s.owner_id = u.id)
      when 'sellers' then exists (select 1 from public.stores s where s.owner_id = u.id)
      when 'sellers_no_products' then exists (
        select 1 from public.stores s
        where s.owner_id = u.id
          and not exists (select 1 from public.products p where p.store_id = s.id and p.status = 'published')
      )
      when 'inactive' then coalesce(u.last_sign_in_at, u.created_at) < now() - interval '30 days'
      else false
    end;
$$;
revoke execute on function private.admin_audience(text) from public, anon, authenticated;

-- ------------------------------------------------------------ Tableau de bord
create or replace function public.admin_dashboard()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ' using errcode = '42501';
  end if;
  return json_build_object(
    'users', (select count(*) from auth.users u where not coalesce(u.is_anonymous, false) and u.deleted_at is null),
    'users_week', (select count(*) from auth.users u where not coalesce(u.is_anonymous, false) and u.created_at > now() - interval '7 days'),
    'unconfirmed', (select count(*) from auth.users u where not coalesce(u.is_anonymous, false) and u.email is not null and u.email_confirmed_at is null),
    'banned', (select count(*) from auth.users u where u.banned_until > now()),
    'stores', (select count(*) from public.stores),
    'stores_pending', (select count(*) from public.stores where status = 'pending_review'),
    'orders', (select count(*) from public.orders),
    'orders_week', (select count(*) from public.orders where created_at > now() - interval '7 days'),
    'reports_open', (select count(*) from public.reports where status = 'open'),
    'push_devices', (select count(*) from public.push_tokens)
  );
end;
$$;
revoke execute on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;

-- ------------------------------------------------------------ Liste des utilisateurs
create or replace function public.admin_list_users(p_search text default null, p_filter text default 'all', p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid,
  email text,
  full_name text,
  phone text,
  city text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  confirmed boolean,
  providers text[],
  store_name text,
  store_slug text,
  store_status text,
  orders_count bigint,
  warnings_count bigint,
  suspended boolean,
  banned boolean,
  is_admin boolean,
  push_enabled boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ' using errcode = '42501';
  end if;
  return query
  select
    u.id,
    u.email::text,
    p.full_name::text,
    coalesce(nullif(p.phone, ''), nullif(u.phone, ''))::text,
    p.city::text,
    u.created_at,
    u.last_sign_in_at,
    (u.email_confirmed_at is not null or u.phone_confirmed_at is not null),
    coalesce((select array_agg(distinct i.provider::text) from auth.identities i where i.user_id = u.id), '{}'::text[]),
    s.name::text,
    s.slug::text,
    s.status::text,
    (select count(*) from public.orders o where o.buyer_id = u.id),
    (select count(*) from public.moderation_actions m where m.target_user_id = u.id and m.action = 'warn_user'),
    exists (select 1 from private.suspended_users su where su.user_id = u.id),
    coalesce(u.banned_until > now(), false),
    exists (select 1 from private.admins a where a.user_id = u.id),
    exists (select 1 from public.push_tokens t where t.user_id = u.id)
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join lateral (select st.name, st.slug, st.status from public.stores st where st.owner_id = u.id order by st.created_at limit 1) s on true
  where not coalesce(u.is_anonymous, false)
    and u.deleted_at is null
    and (
      v_q is null
      or u.email ilike '%' || v_q || '%'
      or p.full_name ilike '%' || v_q || '%'
      or coalesce(p.phone, u.phone, '') ilike '%' || v_q || '%'
      or s.name ilike '%' || v_q || '%'
    )
    and case coalesce(p_filter, 'all')
      when 'all' then true
      when 'unconfirmed' then u.email_confirmed_at is null and u.phone_confirmed_at is null
      when 'sellers' then s.name is not null
      when 'banned' then coalesce(u.banned_until > now(), false) or exists (select 1 from private.suspended_users su where su.user_id = u.id)
      when 'warned' then exists (select 1 from public.moderation_actions m where m.target_user_id = u.id and m.action = 'warn_user')
      else true
    end
  order by u.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_list_users(text, text, integer, integer) from public, anon;
grant execute on function public.admin_list_users(text, text, integer, integer) to authenticated;

-- ------------------------------------------------------------ Actions sur un compte
-- message : notification « Message de l'équipe BoutiQ » ; warn : avertissement (compté) ;
-- ban : compte bloqué (plus de connexion, plus d'écriture) ; unban : levée du blocage.
create or replace function public.admin_user_action(p_user_id uuid, p_action text, p_title text default null, p_body text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_warns bigint;
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'Compte introuvable';
  end if;
  if p_action in ('ban', 'warn') and p_user_id = v_uid then
    raise exception 'Impossible de vous sanctionner vous-même';
  end if;
  if p_action = 'ban' and exists (select 1 from private.admins a where a.user_id = p_user_id) then
    raise exception 'Impossible de bannir un compte de l’équipe BoutiQ';
  end if;
  if char_length(coalesce(v_body, '')) > 500 or char_length(coalesce(v_title, '')) > 80 then
    raise exception 'Message trop long (titre 80, texte 500 caractères au plus)';
  end if;

  if p_action = 'message' then
    if v_body is null then raise exception 'Écrivez le message'; end if;
    insert into public.notifications (user_id, kind, title, body)
    values (p_user_id, 'admin_message', coalesce(v_title, 'Message de l’équipe BoutiQ'), v_body);
    insert into public.moderation_actions (admin_id, action, target_user_id, reason)
    values (v_uid, 'message_user', p_user_id, left(v_body, 500));

  elsif p_action = 'warn' then
    if v_body is null then raise exception 'Indiquez le motif de l’avertissement'; end if;
    select count(*) + 1 into v_warns from public.moderation_actions m where m.target_user_id = p_user_id and m.action = 'warn_user';
    insert into public.notifications (user_id, kind, title, body)
    values (
      p_user_id, 'admin_warning', 'Avertissement de l’équipe BoutiQ',
      v_body || case when v_warns >= 2 then ' Attention : un nouveau manquement peut entraîner la fermeture de votre compte.' else '' end
    );
    insert into public.moderation_actions (admin_id, action, target_user_id, reason)
    values (v_uid, 'warn_user', p_user_id, left(v_body, 500));

  elsif p_action = 'ban' then
    if v_body is null then raise exception 'Indiquez le motif du bannissement'; end if;
    update auth.users set banned_until = 'infinity' where id = p_user_id;
    insert into private.suspended_users (user_id, reason, suspended_by)
    values (p_user_id, v_body, v_uid)
    on conflict (user_id) do update set reason = excluded.reason, suspended_by = excluded.suspended_by, created_at = now();
    -- Les téléphones de ce compte ne reçoivent plus rien.
    delete from public.push_tokens where user_id = p_user_id;
    insert into public.moderation_actions (admin_id, action, target_user_id, reason)
    values (v_uid, 'ban_user', p_user_id, left(v_body, 500));

  elsif p_action = 'unban' then
    update auth.users set banned_until = null where id = p_user_id;
    delete from private.suspended_users where user_id = p_user_id;
    insert into public.notifications (user_id, kind, title, body)
    values (p_user_id, 'admin_message', 'Votre compte est de nouveau actif', 'L’équipe BoutiQ a réactivé votre compte. Merci de respecter les règles de la communauté.');
    insert into public.moderation_actions (admin_id, action, target_user_id, reason)
    values (v_uid, 'unban_user', p_user_id, v_body);

  else
    raise exception 'Action inconnue';
  end if;
end;
$$;
revoke execute on function public.admin_user_action(uuid, text, text, text) from public, anon;
grant execute on function public.admin_user_action(uuid, text, text, text) to authenticated;

-- Historique des actions sur un compte (pour la fiche utilisateur).
create or replace function public.admin_user_history(p_user_id uuid)
returns table (created_at timestamptz, action text, reason text, admin_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ' using errcode = '42501';
  end if;
  return query
  select m.created_at, m.action, m.reason, coalesce(p.full_name, 'Équipe BoutiQ')
  from public.moderation_actions m
  left join public.profiles p on p.id = m.admin_id
  where m.target_user_id = p_user_id
  order by m.created_at desc
  limit 50;
end;
$$;
revoke execute on function public.admin_user_history(uuid) from public, anon;
grant execute on function public.admin_user_history(uuid) to authenticated;

-- ------------------------------------------------------------ Envois à tout un public
create or replace function public.admin_audience_count(p_audience text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ' using errcode = '42501';
  end if;
  return json_build_object(
    'accounts', (select count(*) from private.admin_audience(p_audience)),
    'devices', (select count(distinct t.token) from public.push_tokens t where t.user_id in (select a.user_id from private.admin_audience(p_audience) a))
  );
end;
$$;
revoke execute on function public.admin_audience_count(text) from public, anon;
grant execute on function public.admin_audience_count(text) to authenticated;

create or replace function public.admin_broadcast(p_audience text, p_title text, p_body text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_count integer;
begin
  if not private.is_admin() then
    raise exception 'Réservé à l’équipe BoutiQ' using errcode = '42501';
  end if;
  if p_audience not in ('all', 'unconfirmed', 'buyers', 'sellers', 'sellers_no_products', 'inactive') then
    raise exception 'Public inconnu';
  end if;
  if char_length(v_title) not between 1 and 80 or char_length(v_body) not between 1 and 500 then
    raise exception 'Titre (80 caractères) et texte (500 caractères) obligatoires';
  end if;
  -- Garde-fou : pas plus d'un envoi par minute (évite un double appui).
  if exists (select 1 from public.admin_broadcasts b where b.created_at > now() - interval '1 minute') then
    raise exception 'Un envoi vient de partir. Attendez une minute avant le suivant.';
  end if;

  insert into public.notifications (user_id, kind, title, body)
  select a.user_id, 'announcement', v_title, v_body from private.admin_audience(p_audience) a;
  get diagnostics v_count = row_count;

  insert into public.admin_broadcasts (admin_id, audience, title, body, recipients)
  values (v_uid, p_audience, v_title, v_body, v_count);
  return v_count;
end;
$$;
revoke execute on function public.admin_broadcast(text, text, text) from public, anon;
grant execute on function public.admin_broadcast(text, text, text) to authenticated;
