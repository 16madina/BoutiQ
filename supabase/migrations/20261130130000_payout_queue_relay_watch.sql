-- Retraits fiables même si le relais FeexPay tombe :
-- 1. un retrait qui ne peut pas partir reste « en attente d'envoi » (l'argent reste réservé) et repart tout seul ;
-- 2. toutes les 5 minutes, une tâche relance les retraits en attente, suit les envois et vérifie le relais ;
-- 3. si le relais ne répond plus depuis 10 minutes, la modération reçoit une notification (push).

-- 1. Suivi des tentatives d'envoi.
alter table public.seller_payouts
  add column if not exists attempts integer not null default 0,
  add column if not exists last_attempt_at timestamptz,
  add column if not exists last_error text;

-- Réserve une tentative d'envoi (évite deux envois en même temps du même retrait).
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
       and (last_attempt_at is null or last_attempt_at < now() - interval '2 minutes')
    returning 1
  )
  select exists (select 1 from c);
$$;

-- 2. Secret de la tâche planifiée (jamais lisible par l'application).
create table if not exists private.app_secrets (
  name text primary key,
  value text not null
);
revoke all on table private.app_secrets from public, anon, authenticated;
insert into private.app_secrets (name, value)
values ('feexpay_cron', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (name) do nothing;

create or replace function public.check_cron_token(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.app_secrets s where s.name = 'feexpay_cron' and s.value = p_token and length(p_token) > 20);
$$;

-- 3. État du relais et alertes à la modération.
create table if not exists private.relay_state (
  id integer primary key default 1 check (id = 1),
  ok boolean not null default true,
  down_since timestamptz,
  alerted_at timestamptz,
  stuck_alerted_at timestamptz,
  checked_at timestamptz,
  detail text
);
revoke all on table private.relay_state from public, anon, authenticated;
insert into private.relay_state (id) values (1) on conflict (id) do nothing;

create or replace function private.notify_admins(p_kind text, p_title text, p_body text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, kind, title, body)
  select a.user_id, p_kind, p_title, p_body from private.admins a;
$$;
revoke execute on function private.notify_admins(text, text, text) from public, anon, authenticated;

create or replace function public.relay_health_report(p_ok boolean, p_stuck integer, p_detail text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s private.relay_state%rowtype;
begin
  select * into s from private.relay_state where id = 1 for update;

  if p_ok then
    if s.alerted_at is not null then
      perform private.notify_admins('relay_up', 'Relais FeexPay rétabli',
        'Le relais répond de nouveau. Les retraits en attente partent automatiquement.');
    end if;
    update private.relay_state
       set ok = true, down_since = null, alerted_at = null, checked_at = now(), detail = left(p_detail, 500)
     where id = 1;
  else
    update private.relay_state
       set ok = false, down_since = coalesce(down_since, now()), checked_at = now(), detail = left(p_detail, 500)
     where id = 1
    returning * into s;
    -- Alerte après 10 minutes de panne, puis rappel toutes les 6 heures.
    if s.down_since <= now() - interval '9 minutes'
       and (s.alerted_at is null or s.alerted_at <= now() - interval '6 hours') then
      perform private.notify_admins('relay_down', 'Relais FeexPay en panne',
        'Les retraits des vendeurs sont mis en attente. Redémarrez le serveur kotiz-relay dans Lightsail (ou vérifiez le relais de secours).');
      update private.relay_state set alerted_at = now() where id = 1;
    end if;
  end if;

  -- Retraits bloqués depuis plus de 30 minutes (relais, adresse IP refusée par FeexPay, solde FeexPay…).
  if coalesce(p_stuck, 0) > 0 and (s.stuck_alerted_at is null or s.stuck_alerted_at <= now() - interval '6 hours') then
    perform private.notify_admins('payouts_stuck', 'Retraits en attente',
      format('%s retrait(s) de vendeurs attendent depuis plus de 30 minutes. Vérifiez le relais et votre solde FeexPay.', p_stuck));
    update private.relay_state set stuck_alerted_at = now() where id = 1;
  end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.claim_payout_attempt(uuid)',
    'public.check_cron_token(text)',
    'public.relay_health_report(boolean, integer, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 4. Tâche toutes les 5 minutes : la fonction feexpay (action « cron ») fait le travail.
create extension if not exists pg_cron;

select cron.unschedule('feexpay-watch') where exists (select 1 from cron.job where jobname = 'feexpay-watch');
select cron.schedule(
  'feexpay-watch',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://ddfnbjdsszopriydvhaf.supabase.co/functions/v1/feexpay',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-token', (select value from private.app_secrets where name = 'feexpay_cron')
      ),
      body := '{"action":"cron"}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);
