-- « Mot de passe oublié » : limite d'envoi des liens (fonction send-password-reset).
-- 1 lien par minute et 3 par heure pour une même adresse, 30 par heure en tout.

create table if not exists private.password_reset_log (
  id bigint generated always as identity primary key,
  email text not null,
  created_at timestamptz not null default now()
);
create index if not exists password_reset_log_email_idx on private.password_reset_log (email, created_at desc);

create or replace function public.note_password_reset(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
begin
  delete from private.password_reset_log where created_at < now() - interval '1 day';
  if exists (select 1 from private.password_reset_log where email = v_email and created_at > now() - interval '1 minute') then
    return 'too_soon';
  end if;
  if (select count(*) from private.password_reset_log where email = v_email and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from private.password_reset_log where created_at > now() - interval '1 hour') >= 30 then
    return 'too_many';
  end if;
  insert into private.password_reset_log (email) values (v_email);
  return 'ok';
end;
$$;

revoke all on function public.note_password_reset(text) from public, anon, authenticated;
grant execute on function public.note_password_reset(text) to service_role;
