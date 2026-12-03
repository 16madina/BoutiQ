-- Inscription en deux temps et vérification de l'e-mail par BoutiQ (envoi via Resend).
--
-- 1. Formulaire d'inscription : prénom, nom, pays, téléphone, « avez-vous une boutique ? » et son nom.
--    onboarded_at : formulaire rempli (les comptes existants sont considérés comme inscrits).
-- 2. E-mail vérifié : email_verified_at, posé UNIQUEMENT par le serveur (lien reçu par e-mail).
--    Google, Apple et le SMS valent vérification. Les comptes existants (déjà confirmés par
--    l'ancien e-mail de Supabase) sont marqués vérifiés.
-- 3. Tant que l'e-mail n'est pas vérifié : pas de commande, pas de boutique, pas de produit publié.

alter table public.profiles
  add column first_name text check (char_length(first_name) <= 40),
  add column last_name text check (char_length(last_name) <= 40),
  add column country text check (country ~ '^[A-Z]{2}$'),
  add column has_store boolean,
  add column planned_store_name text check (char_length(planned_store_name) <= 60),
  add column onboarded_at timestamptz,
  add column email_verified_at timestamptz;

-- L'application ne peut ni poser ni changer email_verified_at (seules les fonctions du serveur le peuvent).
create or replace function private.protect_email_verified()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.email_verified_at := null;
    else
      new.email_verified_at := old.email_verified_at;
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_protect_email_verified before insert or update on public.profiles
  for each row execute function private.protect_email_verified();

-- Comptes existants : vérifiés et inscrits (personne n'est bloqué ni renvoyé au formulaire).
update public.profiles p
   set email_verified_at = coalesce(u.email_confirmed_at, u.phone_confirmed_at, now()),
       onboarded_at = now()
  from auth.users u
 where u.id = p.id and not u.is_anonymous
   and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null);

-- E-mail vérifié : par lien BoutiQ, ou compte Google / Apple, ou numéro confirmé par SMS.
create or replace function private.email_verified(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = p_user and email_verified_at is not null)
      or exists (select 1 from auth.identities where user_id = p_user and provider in ('google', 'apple'))
      or exists (select 1 from auth.users where id = p_user and not is_anonymous
                   and phone_confirmed_at is not null and coalesce(email, '') = '');
$$;
revoke execute on function private.email_verified(uuid) from public, anon, authenticated;

-- État du compte pour l'application (bouton « Vérifier mon e-mail », formulaire d'inscription).
create or replace function public.account_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'email_verified', private.email_verified(u.id),
    'email', u.email,
    'onboarded', p.onboarded_at is not null,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'country', p.country,
    'has_store', p.has_store,
    'planned_store_name', p.planned_store_name)
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = (select auth.uid());
$$;
revoke execute on function public.account_status() from public, anon;
grant execute on function public.account_status() to authenticated;

-- ---------------------------------------------------------------------------
-- Liens de vérification (le jeton n'est gardé que haché ; valable 24 h, une seule fois)
-- ---------------------------------------------------------------------------
create table private.email_verifications (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_verifications_user_idx on private.email_verifications (user_id, created_at desc);

-- Appelée par la fonction d'envoi (clé serveur) : enregistre le lien, limite les envois.
create or replace function public.create_email_verification(p_user uuid, p_email text, p_token_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from private.email_verifications
              where user_id = p_user and created_at > now() - interval '60 seconds') then
    raise exception 'too_soon' using errcode = 'P0001';
  end if;
  if (select count(*) from private.email_verifications
       where user_id = p_user and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  insert into private.email_verifications (token_hash, user_id, email, expires_at)
  values (p_token_hash, p_user, lower(p_email), now() + interval '24 hours');
end;
$$;
revoke execute on function public.create_email_verification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_email_verification(uuid, text, text) to service_role;

-- Lien touché : vérifie l'e-mail. Le jeton suffit (il n'a été envoyé qu'à cette adresse).
create or replace function public.verify_email(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row private.email_verifications%rowtype;
  v_email text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  select * into v_row from private.email_verifications
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  select lower(email) into v_email from auth.users where id = v_row.user_id;
  if v_row.used_at is not null then
    return jsonb_build_object('ok', true, 'already', true, 'email', v_row.email);
  end if;
  if v_row.expires_at < now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if v_email is distinct from v_row.email then
    return jsonb_build_object('ok', false, 'reason', 'email_changed');
  end if;
  update private.email_verifications set used_at = now() where token_hash = v_row.token_hash;
  update public.profiles set email_verified_at = now() where id = v_row.user_id;
  return jsonb_build_object('ok', true, 'email', v_row.email);
end;
$$;
revoke execute on function public.verify_email(text) from public;
grant execute on function public.verify_email(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pas d'achat ni de vente avant la vérification de l'e-mail
-- ---------------------------------------------------------------------------
create or replace function private.require_verified_buyer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.email_verified(new.buyer_id) then
    raise exception 'Vérifiez votre adresse e-mail avant de commander (Profil → Vérifier mon e-mail).' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger orders_require_verified_buyer before insert on public.orders
  for each row execute function private.require_verified_buyer();

create or replace function private.require_verified_seller()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.email_verified(new.owner_id) then
    raise exception 'Vérifiez votre adresse e-mail avant d’ouvrir votre boutique (Profil → Vérifier mon e-mail).' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger stores_require_verified_seller before insert on public.stores
  for each row execute function private.require_verified_seller();

create or replace function private.require_verified_publisher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published')
     and not private.email_verified((select owner_id from public.stores where id = new.store_id)) then
    raise exception 'Vérifiez votre adresse e-mail avant de publier vos produits (Profil → Vérifier mon e-mail).' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger products_require_verified_publisher before insert or update of status on public.products
  for each row execute function private.require_verified_publisher();

revoke execute on function private.protect_email_verified() from public, anon, authenticated;
revoke execute on function private.require_verified_buyer() from public, anon, authenticated;
revoke execute on function private.require_verified_seller() from public, anon, authenticated;
revoke execute on function private.require_verified_publisher() from public, anon, authenticated;

-- Pour la fonction d'envoi (clé serveur) : l'e-mail est-il déjà vérifié ?
create or replace function public.email_verified_for(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.email_verified(p_user) $$;
revoke execute on function public.email_verified_for(uuid) from public, anon, authenticated;
grant execute on function public.email_verified_for(uuid) to service_role;
