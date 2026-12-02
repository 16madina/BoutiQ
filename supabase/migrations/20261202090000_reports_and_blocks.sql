-- =============================================================================
-- Signalements et blocage (App Store, règle 1.2 : contenus publiés par les utilisateurs)
--
--   - reports      : signaler une boutique, un produit ou une conversation (motif + commentaire).
--                    L'auteur lit ses signalements ; la modération (private.is_admin) lit et
--                    traite tout. Chaque nouveau signalement prévient les modérateurs.
--   - user_blocks  : bloquer une boutique (son propriétaire) ou un client depuis une conversation.
--                    La personne bloquée ne peut plus écrire à celle qui l'a bloquée ;
--                    la conversation disparaît de la boîte de celle qui a bloqué ;
--                    la boutique bloquée disparaît de son accueil et de sa recherche (côté app).
--                    Déblocage depuis Paramètres.
-- =============================================================================

-- ------------------------------------------------------------ Signalements
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('store', 'product', 'conversation')),
  -- Identifiant affiché par l'app (adresse de boutique, produit d'exemple…) et nom lisible.
  target_ref text check (char_length(target_ref) <= 140),
  target_label text check (char_length(target_label) <= 140),
  store_id uuid references public.stores (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  conversation_id uuid references public.conversations (id) on delete set null,
  -- Compte visé (propriétaire de la boutique, ou l'autre personne de la conversation).
  reported_user_id uuid references auth.users (id) on delete set null,
  reason text not null check (reason in ('counterfeit', 'scam', 'offensive', 'harassment', 'other')),
  comment text check (char_length(comment) <= 1000),
  -- Conversation signalée : copie des derniers messages pour que la modération puisse juger.
  context text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution_note text check (char_length(resolution_note) <= 500),
  handled_by uuid references auth.users (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index reports_status_idx on public.reports (status, created_at desc);
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index reports_store_idx on public.reports (store_id);
create index reports_product_idx on public.reports (product_id);
create index reports_conversation_idx on public.reports (conversation_id);
create index reports_reported_user_idx on public.reports (reported_user_id);
create index reports_handled_by_idx on public.reports (handled_by);

alter table public.reports enable row level security;

create policy "reports: création par l'auteur" on public.reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()));
create policy "reports: lecture par l'auteur ou la modération" on public.reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_admin()));
create policy "reports: traitement par la modération" on public.reports
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant insert (target_type, target_ref, target_label, store_id, product_id, conversation_id, reason, comment)
  on public.reports to authenticated;
grant update (status, resolution_note) on public.reports to authenticated;

-- Avant l'enregistrement : on complète et on vérifie (boutique du produit, participant de la conversation…).
create or replace function private.report_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv public.conversations%rowtype;
  v_owner uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  new.reporter_id := v_uid;
  new.status := 'open';
  new.resolution_note := null;
  new.handled_by := null;
  new.handled_at := null;
  new.context := null;
  new.reported_user_id := null;
  new.comment := nullif(left(btrim(coalesce(new.comment, '')), 1000), '');
  new.target_ref := nullif(left(btrim(coalesce(new.target_ref, '')), 140), '');
  new.target_label := nullif(left(btrim(coalesce(new.target_label, '')), 140), '');

  -- Garde-fou contre les abus : 30 signalements par jour et par compte.
  if (select count(*) from public.reports r where r.reporter_id = v_uid and r.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Trop de signalements aujourd’hui. Réessayez demain.';
  end if;

  if new.product_id is not null then
    select p.store_id, p.name into v_owner, v_name from public.products p where p.id = new.product_id;
    if not found then
      new.product_id := null;
    else
      new.store_id := v_owner;
      new.target_label := coalesce(new.target_label, left(v_name, 140));
    end if;
    v_owner := null;
  end if;

  if new.conversation_id is not null then
    select * into v_conv from public.conversations c where c.id = new.conversation_id;
    if not found or (v_conv.buyer_id <> v_uid and not private.is_store_owner(v_conv.store_id)) then
      raise exception 'Conversation introuvable' using errcode = '42501';
    end if;
    new.store_id := v_conv.store_id;
    select s.owner_id into v_owner from public.stores s where s.id = v_conv.store_id;
    new.reported_user_id := case when v_conv.buyer_id = v_uid then v_owner else v_conv.buyer_id end;
    -- Les 30 derniers messages, du plus ancien au plus récent.
    select string_agg(
             to_char(m.created_at at time zone 'UTC', 'DD/MM HH24:MI') || ' · '
               || case when m.sender_id = v_conv.buyer_id then 'Client' else 'Boutique' end
               || case when m.sender_id = v_uid then ' (auteur du signalement)' else '' end
               || ' : ' || m.body,
             E'\n' order by m.created_at)
      into new.context
      from (select * from public.messages x where x.conversation_id = v_conv.id order by x.created_at desc limit 30) m;
  end if;

  if new.store_id is not null then
    select s.owner_id, s.name into v_owner, v_name from public.stores s where s.id = new.store_id;
    if not found then
      new.store_id := null;
    else
      new.reported_user_id := coalesce(new.reported_user_id, v_owner);
      if new.target_type = 'store' then
        new.target_label := coalesce(new.target_label, left(v_name, 140));
      end if;
    end if;
  end if;

  if new.reported_user_id = v_uid then
    raise exception 'Vous ne pouvez pas signaler votre propre boutique';
  end if;
  return new;
end;
$$;
revoke execute on function private.report_before_insert() from public, anon, authenticated;
create trigger reports_before_insert before insert on public.reports
  for each row execute function private.report_before_insert();

-- Après l'enregistrement : les modérateurs reçoivent une notification (et donc un push).
create or replace function private.report_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify_admins(
    'report_new',
    'Nouveau signalement',
    case new.reason
      when 'counterfeit' then 'Contrefaçon ou produit interdit'
      when 'scam' then 'Arnaque'
      when 'offensive' then 'Contenu choquant'
      when 'harassment' then 'Harcèlement'
      else 'Autre'
    end
    || ' · '
    || case new.target_type when 'store' then 'boutique' when 'product' then 'produit' else 'conversation' end
    || coalesce(' « ' || new.target_label || ' »', '')
    || '. À traiter sous 24 h.'
  );
  return null;
end;
$$;
revoke execute on function private.report_after_insert() from public, anon, authenticated;
create trigger reports_after_insert after insert on public.reports
  for each row execute function private.report_after_insert();

-- Traitement : qui et quand ; l'auteur est prévenu que son signalement a été examiné.
create or replace function private.report_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'resolved' and old.status <> 'resolved' then
    new.handled_by := (select auth.uid());
    new.handled_at := now();
    insert into public.notifications (user_id, kind, title, body)
    values (
      new.reporter_id,
      'report_resolved',
      'Signalement examiné',
      'Merci. L’équipe BoutiQ a examiné votre signalement'
        || coalesce(' concernant « ' || new.target_label || ' »', '') || '.'
    );
  elsif new.status = 'open' then
    new.handled_by := null;
    new.handled_at := null;
  end if;
  new.resolution_note := nullif(left(btrim(coalesce(new.resolution_note, '')), 500), '');
  return new;
end;
$$;
revoke execute on function private.report_before_update() from public, anon, authenticated;
create trigger reports_before_update before update on public.reports
  for each row execute function private.report_before_update();

-- Liste pour l'écran Modération, avec les noms utiles.
create or replace function public.admin_list_reports(p_status text default 'open')
returns table (
  id uuid,
  created_at timestamptz,
  status text,
  reason text,
  comment text,
  target_type text,
  target_ref text,
  target_label text,
  store_id uuid,
  store_slug text,
  store_name text,
  product_id uuid,
  product_name text,
  conversation_id uuid,
  context text,
  reporter_name text,
  reported_name text,
  resolution_note text,
  handled_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Réservé à la modération BoutiQ' using errcode = '42501';
  end if;
  return query
    select r.id, r.created_at, r.status, r.reason, r.comment, r.target_type, r.target_ref, r.target_label,
           r.store_id, s.slug::text, s.name, r.product_id, p.name, r.conversation_id, r.context,
           coalesce(nullif(btrim(rp.full_name), ''), 'Client'),
           coalesce(nullif(btrim(tp.full_name), ''), case when r.reported_user_id is null then null else 'Client' end),
           r.resolution_note, r.handled_at
      from public.reports r
      left join public.stores s on s.id = r.store_id
      left join public.products p on p.id = r.product_id
      left join public.profiles rp on rp.id = r.reporter_id
      left join public.profiles tp on tp.id = r.reported_user_id
     where r.status = p_status
     order by case when p_status = 'open' then r.created_at end asc,
              r.created_at desc
     limit 200;
end;
$$;
revoke execute on function public.admin_list_reports(text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;

-- ------------------------------------------------------------ Blocage
create table public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  -- Boutique bloquée (cachée de l'accueil et de la recherche) ; vide pour un client bloqué.
  store_id uuid references public.stores (id) on delete set null,
  -- Nom affiché dans Paramètres > Comptes bloqués.
  label text not null default '',
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);
create index user_blocks_store_idx on public.user_blocks (store_id);

alter table public.user_blocks enable row level security;
create policy "user_blocks: lecture des siens" on public.user_blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy "user_blocks: débloquer" on public.user_blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));
-- La création passe par block_store / block_conversation (on ne connaît pas l'identifiant du vendeur).
revoke all on public.user_blocks from anon, authenticated;
grant select, delete on public.user_blocks to authenticated;

-- a a-t-il bloqué b ?
create or replace function private.has_blocked(p_blocker uuid, p_blocked uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_blocks b where b.blocker_id = p_blocker and b.blocked_id = p_blocked);
$$;
revoke execute on function private.has_blocked(uuid, uuid) from public, anon, authenticated;

create or replace function public.block_store(p_store_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  select s.owner_id, s.name into v_owner, v_name from public.stores s where s.id = p_store_id;
  if not found then
    raise exception 'Boutique introuvable';
  end if;
  if v_owner = v_uid then
    raise exception 'Vous ne pouvez pas bloquer votre propre boutique';
  end if;
  insert into public.user_blocks (blocker_id, blocked_id, store_id, label)
  values (v_uid, v_owner, p_store_id, left(v_name, 140))
  on conflict (blocker_id, blocked_id) do update set store_id = excluded.store_id, label = excluded.label;
end;
$$;

-- Bloque l'autre personne d'une conversation (la boutique pour un client, le client pour un vendeur).
create or replace function public.block_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv public.conversations%rowtype;
  v_owner uuid;
  v_store_name text;
  v_buyer_name text;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  select * into v_conv from public.conversations c where c.id = p_conversation_id;
  if not found then
    raise exception 'Conversation introuvable';
  end if;
  select s.owner_id, s.name into v_owner, v_store_name from public.stores s where s.id = v_conv.store_id;
  if v_conv.buyer_id = v_uid then
    insert into public.user_blocks (blocker_id, blocked_id, store_id, label)
    values (v_uid, v_owner, v_conv.store_id, left(v_store_name, 140))
    on conflict (blocker_id, blocked_id) do update set store_id = excluded.store_id, label = excluded.label;
  elsif v_owner = v_uid then
    select coalesce(nullif(btrim(p.full_name), ''), 'Client') into v_buyer_name from public.profiles p where p.id = v_conv.buyer_id;
    insert into public.user_blocks (blocker_id, blocked_id, store_id, label)
    values (v_uid, v_conv.buyer_id, null, left(coalesce(v_buyer_name, 'Client'), 140))
    on conflict (blocker_id, blocked_id) do nothing;
  else
    raise exception 'Conversation introuvable' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.block_store(uuid) from public, anon;
revoke execute on function public.block_conversation(uuid) from public, anon;
grant execute on function public.block_store(uuid) to authenticated;
grant execute on function public.block_conversation(uuid) to authenticated;

-- ------------------------------------------------------------ Messagerie : respect du blocage
create or replace function public.open_conversation(p_store_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  select s.owner_id into v_owner from public.stores s where s.id = p_store_id;
  if not found then
    raise exception 'Boutique introuvable';
  end if;
  if v_owner = v_uid then
    raise exception 'Vous ne pouvez pas écrire à votre propre boutique';
  end if;
  if private.has_blocked(v_uid, v_owner) then
    raise exception 'Vous avez bloqué cette boutique. Débloquez-la dans Paramètres pour lui écrire.';
  end if;
  if private.has_blocked(v_owner, v_uid) then
    raise exception 'Cette boutique ne reçoit plus vos messages.';
  end if;
  insert into public.conversations (store_id, buyer_id)
  values (p_store_id, v_uid)
  on conflict (store_id, buyer_id) do update set store_id = excluded.store_id
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.send_message(p_conversation_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv public.conversations%rowtype;
  v_body text := btrim(coalesce(p_body, ''));
  v_seller boolean;
  v_other uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if char_length(v_body) = 0 then
    raise exception 'Message vide';
  end if;
  select * into v_conv from public.conversations c where c.id = p_conversation_id;
  if not found then
    raise exception 'Conversation introuvable';
  end if;
  v_seller := private.is_store_owner(v_conv.store_id);
  if v_conv.buyer_id <> v_uid and not v_seller then
    raise exception 'Conversation introuvable' using errcode = '42501';
  end if;

  -- Blocage, dans les deux sens.
  v_other := case when v_seller then v_conv.buyer_id
                  else (select s.owner_id from public.stores s where s.id = v_conv.store_id) end;
  if private.has_blocked(v_other, v_uid) then
    raise exception 'Cette personne ne reçoit plus vos messages.';
  end if;
  if private.has_blocked(v_uid, v_other) then
    raise exception 'Vous avez bloqué cette personne. Débloquez-la dans Paramètres pour lui écrire.';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (p_conversation_id, v_uid, left(v_body, 1000))
  returning id into v_id;

  update public.conversations
     set last_message = left(v_body, 140),
         last_message_at = now(),
         last_sender_id = v_uid,
         buyer_unread = case when v_seller then buyer_unread + 1 else buyer_unread end,
         seller_unread = case when v_seller then seller_unread else seller_unread + 1 end
   where id = p_conversation_id;
  return v_id;
end;
$$;

-- Boîte de réception : sans les conversations avec une personne que j'ai bloquée.
create or replace function public.my_conversations()
returns table (
  id uuid,
  role text,
  store_id uuid,
  store_slug text,
  store_name text,
  store_logo_path text,
  buyer_name text,
  last_message text,
  last_message_at timestamptz,
  last_from_me boolean,
  unread integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id,
         case when c.buyer_id = (select auth.uid()) then 'buyer' else 'seller' end,
         s.id, s.slug::text, s.name, s.logo_path,
         coalesce(nullif(btrim(p.full_name), ''), 'Client'),
         c.last_message, c.last_message_at,
         c.last_sender_id = (select auth.uid()),
         case when c.buyer_id = (select auth.uid()) then c.buyer_unread else c.seller_unread end
    from public.conversations c
    join public.stores s on s.id = c.store_id
    left join public.profiles p on p.id = c.buyer_id
   where c.last_message <> ''
     and (c.buyer_id = (select auth.uid()) or s.owner_id = (select auth.uid()))
     and not exists (
       select 1 from public.user_blocks b
        where b.blocker_id = (select auth.uid())
          and b.blocked_id = case when c.buyer_id = (select auth.uid()) then s.owner_id else c.buyer_id end
     )
   order by c.last_message_at desc
   limit 200;
$$;
