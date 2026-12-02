-- =============================================================================
-- Modération des messages (suite de 20261202090000_reports_and_blocks)
--
--   1. Filtre automatique : un message qui contient un mot de private.blocked_terms
--      (insultes, menaces, contenus sexuels ou haineux) est refusé avant l'envoi,
--      avec un message clair pour l'expéditeur.
--   2. Anti-arnaque : un message qui ressemble à une demande de paiement hors de BoutiQ
--      (Mobile Money, « envoie l'argent », « paie avant », lien externe, numéro…) est
--      envoyé mais marqué (messages.warning) : l'app avertit le destinataire.
--      Règles : boutiq.pro/conditions, section 7.
--   3. Sanctions depuis un signalement (admin_moderate) : masquer un message, suspendre
--      la boutique, suspendre le compte (il ne peut plus écrire). Chaque action est
--      tracée dans public.moderation_actions (qui, quoi, quand, pourquoi).
--   4. Signaler un message précis (reports.message_id) : il est mis en évidence en Modération.
--
-- Compléter les listes (éditeur SQL de Supabase) :
--   insert into private.blocked_terms (term, category, language) values ('mot', 'insulte', 'fr');
--   insert into private.scam_patterns (pattern, label) values ('expression réguliere', 'Description');
-- Les mots s'écrivent en minuscules, sans accents (« batard » couvre « bâtard », « BATARD »,
-- « b4tard » et les pluriels simples). Liste de départ à faire relire par des locuteurs.
-- =============================================================================

create extension if not exists unaccent with schema extensions;

-- ------------------------------------------------------------ Texte normalisé
-- Minuscules, sans accents, chiffres « déguisés » remplacés (b4tard → batard), ponctuation → espaces.
create or replace function private.normalize_words(p_text text)
returns text
language sql
stable
set search_path = ''
as $$
  select btrim(regexp_replace(
    translate(lower(extensions.unaccent(coalesce(p_text, ''))), '0134@$€', 'oieaase'),
    '[^a-z0-9]+', ' ', 'g'));
$$;
revoke execute on function private.normalize_words(text) from public, anon, authenticated;

-- ------------------------------------------------------------ 1. Mots interdits
create table private.blocked_terms (
  term text primary key check (term = lower(term) and char_length(term) between 2 and 60),
  category text not null default 'insulte' check (category in ('insulte', 'menace', 'sexuel', 'haine')),
  language text not null default 'fr',
  created_at timestamptz not null default now()
);
revoke all on table private.blocked_terms from public, anon, authenticated;

insert into private.blocked_terms (term, category, language) values
  -- Insultes (français)
  ('connard', 'insulte', 'fr'), ('connasse', 'insulte', 'fr'), ('conasse', 'insulte', 'fr'),
  ('encule', 'insulte', 'fr'), ('enculer', 'insulte', 'fr'), ('salope', 'insulte', 'fr'),
  ('salaud', 'insulte', 'fr'), ('salopard', 'insulte', 'fr'), ('pute', 'insulte', 'fr'),
  ('fils de pute', 'insulte', 'fr'), ('fdp', 'insulte', 'fr'), ('ta gueule', 'insulte', 'fr'),
  ('batard', 'insulte', 'fr'), ('petasse', 'insulte', 'fr'), ('pouffiasse', 'insulte', 'fr'),
  ('enfoire', 'insulte', 'fr'), ('abruti', 'insulte', 'fr'), ('trou du cul', 'insulte', 'fr'),
  ('nique ta mere', 'insulte', 'fr'), ('ntm', 'insulte', 'fr'), ('niquer', 'insulte', 'fr'),
  ('nique', 'insulte', 'fr'), ('va te faire foutre', 'insulte', 'fr'),
  -- Haine et discrimination
  ('pd', 'haine', 'fr'), ('pede', 'haine', 'fr'), ('tapette', 'haine', 'fr'), ('negro', 'haine', 'fr'),
  ('negre', 'haine', 'fr'), ('bougnoule', 'haine', 'fr'), ('sale noir', 'haine', 'fr'),
  ('sale arabe', 'haine', 'fr'), ('sale juif', 'haine', 'fr'), ('youpin', 'haine', 'fr'),
  ('bamboula', 'haine', 'fr'),
  -- Menaces
  ('je vais te tuer', 'menace', 'fr'), ('je vais te buter', 'menace', 'fr'),
  ('je vais te violer', 'menace', 'fr'), ('je sais ou tu habites', 'menace', 'fr'),
  -- Contenu sexuel
  ('bite', 'sexuel', 'fr'), ('couilles', 'sexuel', 'fr'), ('suce ma', 'sexuel', 'fr'),
  ('porno', 'sexuel', 'fr'), ('nudes', 'sexuel', 'fr'),
  -- Afrique de l'Ouest et centrale (wolof, pidgin, lingala) : à compléter et faire relire
  ('doomu araam', 'insulte', 'wo'), ('doomu haram', 'insulte', 'wo'), ('sa ndey', 'insulte', 'wo'),
  ('sa ndeye', 'insulte', 'wo'), ('ashawo', 'insulte', 'pcm'), ('ashewo', 'insulte', 'pcm'),
  ('ndumba', 'insulte', 'ln'), ('mwana ya ndumba', 'insulte', 'ln');

-- Premier mot interdit trouvé dans un texte (null si aucun). Pluriels simples (s, e, es, x) compris.
create or replace function private.find_blocked_term(p_text text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.term
    from private.blocked_terms t
   where ' ' || private.normalize_words(p_text) || ' '
         ~ ('(^| )' || private.normalize_words(t.term) || '(s|e|es|x)?( |$)')
   order by char_length(t.term) desc
   limit 1;
$$;
revoke execute on function private.find_blocked_term(text) from public, anon, authenticated;

-- ------------------------------------------------------------ 2. Paiement hors BoutiQ
create table private.scam_patterns (
  id serial primary key,
  -- Expression régulière (POSIX), appliquée au texte en minuscules, sans accents ni apostrophes.
  pattern text not null unique,
  label text not null
);
revoke all on table private.scam_patterns from public, anon, authenticated;

insert into private.scam_patterns (pattern, label) values
  ('\m(orange money|mtn (mobile )?money|momo|mobile money|moov money|flooz|t ?money|airtel money|free money|wave|wari|western union|money ?gram)\M',
   'Paiement Mobile Money ou transfert'),
  ('\m(paie|paies|paye|payes|payez|payer|paiement|regle|reglez|regler|reglement|vire|virez|virer|virement)\M.{0,25}\m(d ?abord|avant|a l ?avance|d ?avance|en avance)\M',
   'Paiement demandé avant la livraison'),
  ('\menvo(i|y)[a-z]*\M.{0,20}\m(l ?argent|argent|les sous|sous|fric|cash|frais|montant|somme|acompte|avance)\M',
   'Demande d’envoi d’argent'),
  ('\m(acompte|frais d ?avance|frais de dossier|transfert d ?argent|depot d ?argent)\M',
   'Acompte ou frais d’avance'),
  ('\m(en dehors|hors)\M.{0,15}\m(de )?(boutiq|l ?app|l ?application)\M',
   'Paiement hors de BoutiQ'),
  ('(https?://|www\.)', 'Lien vers un autre site'),
  ('\+?([0-9][ .-]?){8,}', 'Numéro de téléphone ou de compte');

-- Motif d'alerte d'un message (null si rien de suspect). Les liens boutiq.pro ne comptent pas.
create or replace function private.scam_warning(p_text text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.label
    from private.scam_patterns p
   where regexp_replace(
           regexp_replace(lower(extensions.unaccent(coalesce(p_text, ''))), '[''’`]', ' ', 'g'),
           '(https?://)?([a-z0-9-]+\.)*boutiq\.pro[^ ]*', ' ', 'g')
         ~ p.pattern
   order by p.id
   limit 1;
$$;
revoke execute on function private.scam_warning(text) from public, anon, authenticated;

-- ------------------------------------------------------------ Comptes suspendus
create table private.suspended_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text,
  suspended_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
revoke all on table private.suspended_users from public, anon, authenticated;

create or replace function private.is_suspended(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.suspended_users s where s.user_id = p_user);
$$;
revoke execute on function private.is_suspended(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------ Messages : colonnes et filtre
alter table public.messages
  add column warning text,
  add column hidden_at timestamptz;

-- Texte d'origine d'un message masqué (lisible seulement par la modération, hors API).
create table private.hidden_message_bodies (
  message_id uuid primary key references public.messages (id) on delete cascade,
  body text not null,
  hidden_by uuid references auth.users (id) on delete set null,
  reason text,
  hidden_at timestamptz not null default now()
);
revoke all on table private.hidden_message_bodies from public, anon, authenticated;

-- Avant chaque message : compte suspendu → refus ; mot interdit → refus ; demande de paiement → alerte.
create or replace function private.message_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_term text;
begin
  if private.is_suspended(new.sender_id) then
    raise exception 'Votre compte est suspendu par la modération BoutiQ : vous ne pouvez plus envoyer de messages.'
      using errcode = '42501';
  end if;
  v_term := private.find_blocked_term(new.body);
  if v_term is not null then
    raise exception 'Message refusé : il contient un mot injurieux ou choquant (« % »). Les insultes sont interdites sur BoutiQ. Reformulez votre message poliment.', v_term
      using errcode = 'P0001';
  end if;
  new.warning := private.scam_warning(new.body);
  new.hidden_at := null;
  return new;
end;
$$;
revoke execute on function private.message_before_insert() from public, anon, authenticated;
create trigger messages_before_insert before insert on public.messages
  for each row execute function private.message_before_insert();

-- Ouvrir une conversation : refusé pour un compte suspendu ou une boutique suspendue.
create or replace function public.open_conversation(p_store_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
  v_status public.store_status;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  select s.owner_id, s.status into v_owner, v_status from public.stores s where s.id = p_store_id;
  if not found or v_status = 'suspended' then
    raise exception 'Boutique introuvable';
  end if;
  if v_owner = v_uid then
    raise exception 'Vous ne pouvez pas écrire à votre propre boutique';
  end if;
  if private.is_suspended(v_uid) then
    raise exception 'Votre compte est suspendu par la modération BoutiQ : vous ne pouvez plus envoyer de messages.';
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

-- ------------------------------------------------------------ 4. Signaler un message
alter table public.reports
  add column message_id uuid references public.messages (id) on delete set null;
create index reports_message_idx on public.reports (message_id);
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('store', 'product', 'conversation', 'message'));
grant insert (message_id) on public.reports to authenticated;

create or replace function private.report_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv public.conversations%rowtype;
  v_msg public.messages%rowtype;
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

  -- Un message précis : on retrouve sa conversation.
  if new.message_id is not null then
    select * into v_msg from public.messages m where m.id = new.message_id;
    if not found then
      raise exception 'Message introuvable';
    end if;
    if v_msg.sender_id = v_uid then
      raise exception 'Vous ne pouvez pas signaler votre propre message';
    end if;
    new.conversation_id := v_msg.conversation_id;
    new.target_type := 'message';
    new.target_label := coalesce(new.target_label, left(v_msg.body, 140));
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
    new.reported_user_id := case
      when new.message_id is not null then v_msg.sender_id
      when v_conv.buyer_id = v_uid then v_owner
      else v_conv.buyer_id end;
    -- Les 30 derniers messages ; le message signalé est marqué « ► ».
    select string_agg(
             case when m.id = new.message_id then '► ' else '' end
               || to_char(m.created_at at time zone 'UTC', 'DD/MM HH24:MI') || ' · '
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
    || case new.target_type when 'store' then 'boutique' when 'product' then 'produit'
                            when 'message' then 'message' else 'conversation' end
    || coalesce(' « ' || new.target_label || ' »', '')
    || '. À traiter sous 24 h.'
  );
  return null;
end;
$$;

-- ------------------------------------------------------------ 3. Sanctions et trace
create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  admin_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('hide_message', 'restore_message', 'suspend_store', 'restore_store', 'suspend_user', 'unsuspend_user')),
  report_id uuid references public.reports (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  store_id uuid references public.stores (id) on delete set null,
  target_user_id uuid references auth.users (id) on delete set null,
  reason text check (char_length(reason) <= 500)
);
create index moderation_actions_report_idx on public.moderation_actions (report_id, created_at);
create index moderation_actions_admin_idx on public.moderation_actions (admin_id);
create index moderation_actions_message_idx on public.moderation_actions (message_id);
create index moderation_actions_store_idx on public.moderation_actions (store_id);
create index moderation_actions_user_idx on public.moderation_actions (target_user_id);
alter table public.moderation_actions enable row level security;
create policy "moderation_actions: lecture par la modération" on public.moderation_actions
  for select to authenticated using ((select private.is_admin()));
revoke all on public.moderation_actions from anon, authenticated;
grant select on public.moderation_actions to authenticated;

-- Applique une sanction à partir d'un signalement, et la trace.
create or replace function public.admin_moderate(p_report_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rep public.reports%rowtype;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 500), '');
  v_body text;
  v_conv uuid;
  v_owner uuid;
  v_name text;
begin
  if not private.is_admin() then
    raise exception 'Réservé à la modération BoutiQ' using errcode = '42501';
  end if;
  select * into v_rep from public.reports r where r.id = p_report_id;
  if not found then
    raise exception 'Signalement introuvable';
  end if;
  if p_action in ('suspend_store', 'suspend_user') and v_reason is null then
    raise exception 'Indiquez le motif de la suspension';
  end if;

  if p_action = 'hide_message' then
    if v_rep.message_id is null then
      raise exception 'Ce signalement ne vise pas un message précis';
    end if;
    select m.body, m.conversation_id into v_body, v_conv from public.messages m where m.id = v_rep.message_id and m.hidden_at is null;
    if found then
      insert into private.hidden_message_bodies (message_id, body, hidden_by, reason)
      values (v_rep.message_id, v_body, v_uid, v_reason)
      on conflict (message_id) do update set body = excluded.body, hidden_by = excluded.hidden_by, reason = excluded.reason, hidden_at = now();
      update public.messages set body = 'Message supprimé par la modération', hidden_at = now() where id = v_rep.message_id;
      -- Aperçu de la boîte de réception, si c'était le dernier message.
      update public.conversations c set last_message = 'Message supprimé par la modération'
       where c.id = v_conv
         and not exists (select 1 from public.messages x where x.conversation_id = v_conv
                          and x.created_at > (select m.created_at from public.messages m where m.id = v_rep.message_id));
    end if;
    insert into public.moderation_actions (admin_id, action, report_id, message_id, reason)
    values (v_uid, p_action, p_report_id, v_rep.message_id, v_reason);

  elsif p_action = 'restore_message' then
    if v_rep.message_id is null then
      raise exception 'Ce signalement ne vise pas un message précis';
    end if;
    select h.body into v_body from private.hidden_message_bodies h where h.message_id = v_rep.message_id;
    if found then
      update public.messages set body = v_body, hidden_at = null where id = v_rep.message_id;
      delete from private.hidden_message_bodies where message_id = v_rep.message_id;
    end if;
    insert into public.moderation_actions (admin_id, action, report_id, message_id, reason)
    values (v_uid, p_action, p_report_id, v_rep.message_id, v_reason);

  elsif p_action = 'suspend_store' then
    if v_rep.store_id is null then
      raise exception 'Ce signalement ne vise pas une boutique';
    end if;
    update public.stores set status = 'suspended', rejection_reason = left(v_reason, 280)
     where id = v_rep.store_id
    returning owner_id, name into v_owner, v_name;
    if not found then
      raise exception 'Boutique introuvable';
    end if;
    insert into public.notifications (user_id, kind, title, body, store_id)
    values (v_owner, 'store_suspended', 'Votre boutique est suspendue',
            '« ' || v_name || ' » n’est plus visible sur BoutiQ. Motif : ' || left(v_reason, 160), v_rep.store_id);
    insert into public.moderation_actions (admin_id, action, report_id, store_id, target_user_id, reason)
    values (v_uid, p_action, p_report_id, v_rep.store_id, v_owner, v_reason);

  elsif p_action = 'restore_store' then
    if v_rep.store_id is null then
      raise exception 'Ce signalement ne vise pas une boutique';
    end if;
    update public.stores set status = 'verified', rejection_reason = null, verified_at = coalesce(verified_at, now())
     where id = v_rep.store_id and status = 'suspended'
    returning owner_id, name into v_owner, v_name;
    if found then
      insert into public.notifications (user_id, kind, title, body, store_id)
      values (v_owner, 'store_verified', 'Votre boutique est de nouveau visible', '« ' || v_name || ' » peut à nouveau recevoir des commandes.', v_rep.store_id);
    end if;
    insert into public.moderation_actions (admin_id, action, report_id, store_id, target_user_id, reason)
    values (v_uid, p_action, p_report_id, v_rep.store_id, v_owner, v_reason);

  elsif p_action = 'suspend_user' then
    if v_rep.reported_user_id is null then
      raise exception 'Aucun compte visé par ce signalement';
    end if;
    if exists (select 1 from private.admins a where a.user_id = v_rep.reported_user_id) then
      raise exception 'Impossible de suspendre un compte de la modération';
    end if;
    insert into private.suspended_users (user_id, reason, suspended_by)
    values (v_rep.reported_user_id, v_reason, v_uid)
    on conflict (user_id) do update set reason = excluded.reason, suspended_by = excluded.suspended_by, created_at = now();
    insert into public.notifications (user_id, kind, title, body)
    values (v_rep.reported_user_id, 'account_suspended', 'Votre compte est suspendu',
            'Vous ne pouvez plus envoyer de messages sur BoutiQ. Motif : ' || left(v_reason, 160));
    insert into public.moderation_actions (admin_id, action, report_id, target_user_id, reason)
    values (v_uid, p_action, p_report_id, v_rep.reported_user_id, v_reason);

  elsif p_action = 'unsuspend_user' then
    if v_rep.reported_user_id is null then
      raise exception 'Aucun compte visé par ce signalement';
    end if;
    delete from private.suspended_users where user_id = v_rep.reported_user_id;
    insert into public.moderation_actions (admin_id, action, report_id, target_user_id, reason)
    values (v_uid, p_action, p_report_id, v_rep.reported_user_id, v_reason);

  else
    raise exception 'Action inconnue';
  end if;
end;
$$;
revoke execute on function public.admin_moderate(uuid, text, text) from public, anon;
grant execute on function public.admin_moderate(uuid, text, text) to authenticated;

-- Liste pour l'écran Modération : + message visé (texte d'origine, même masqué), état des
-- sanctions et historique des actions.
drop function public.admin_list_reports(text);
create function public.admin_list_reports(p_status text default 'open')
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
  store_status text,
  product_id uuid,
  product_name text,
  conversation_id uuid,
  message_id uuid,
  message_body text,
  message_from text,
  message_hidden boolean,
  context text,
  reporter_name text,
  reported_name text,
  reported_suspended boolean,
  resolution_note text,
  handled_at timestamptz,
  actions jsonb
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
           r.store_id, s.slug::text, s.name, s.status::text, r.product_id, p.name, r.conversation_id,
           r.message_id, coalesce(h.body, m.body),
           case when m.id is null then null when m.sender_id = c.buyer_id then 'Client' else 'Boutique' end,
           m.hidden_at is not null,
           r.context,
           coalesce(nullif(btrim(rp.full_name), ''), 'Client'),
           coalesce(nullif(btrim(tp.full_name), ''), case when r.reported_user_id is null then null else 'Client' end),
           exists (select 1 from private.suspended_users su where su.user_id = r.reported_user_id),
           r.resolution_note, r.handled_at,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'action', a.action, 'reason', a.reason, 'at', a.created_at,
                      'by', coalesce(nullif(btrim(ap.full_name), ''), 'Modération'))
                      order by a.created_at)
               from public.moderation_actions a
               left join public.profiles ap on ap.id = a.admin_id
              where a.report_id = r.id), '[]'::jsonb)
      from public.reports r
      left join public.stores s on s.id = r.store_id
      left join public.products p on p.id = r.product_id
      left join public.messages m on m.id = r.message_id
      left join public.conversations c on c.id = m.conversation_id
      left join private.hidden_message_bodies h on h.message_id = r.message_id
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
