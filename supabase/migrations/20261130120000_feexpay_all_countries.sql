-- Paiement en ligne (FeexPay) ouvert dans tous les pays couverts :
-- Côte d'Ivoire, Sénégal, Bénin, Togo, Burkina Faso, Congo-Brazzaville.
-- Ailleurs, la commande se paie à la livraison (carte et PayPal viendront pour l'Europe et l'Amérique du Nord).
create or replace function private.online_payment_country(p_country text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select replace(translate(lower(btrim(coalesce(p_country, ''))), 'âàäéèêëîïôöûùüç’', 'aaaeeeeiioouuuc'''), '  ', ' ') in (
    'cote d''ivoire', 'ci',
    'senegal', 'sn',
    'benin', 'bj',
    'togo', 'tg',
    'burkina faso', 'bf',
    'congo-brazzaville', 'congo', 'republique du congo', 'cg'
  );
$$;
