-- =============================================================================
-- Suppression du compte avec le portefeuille vendeur (paiements en ligne)
--
-- Avant : un vendeur ayant déjà fait un retrait ne pouvait plus supprimer son compte
-- (seller_payouts.store_id bloquait la suppression de la boutique), et un vendeur
-- pouvait supprimer son compte en laissant de l'argent dans son portefeuille.
--
-- Maintenant :
--  * refusée tant qu'il reste de l'argent à retirer (au moins le minimum de retrait,
--    100 FCFA), qu'un retrait est en cours ou qu'un remboursement client est dû ;
--  * les retraits déjà faits restent enregistrés (obligations comptables), sans lien
--    avec la boutique supprimée.
-- =============================================================================

alter table public.seller_payouts alter column store_id drop not null;
alter table public.seller_payouts drop constraint seller_payouts_store_id_fkey;
alter table public.seller_payouts
  add constraint seller_payouts_store_id_fkey foreign key (store_id) references public.stores (id) on delete set null;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_available bigint;
  v_in_progress bigint;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.orders o
     where o.status in ('pending', 'confirmed', 'shipped')
       and (o.buyer_id = v_uid or o.store_id in (select s.id from public.stores s where s.owner_id = v_uid))
  ) then
    raise exception 'Vous avez des commandes en cours. Terminez-les ou annulez-les avant de supprimer votre compte.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.orders o
     where o.payment_status = 'refund_due'
       and (o.buyer_id = v_uid or o.store_id in (select s.id from public.stores s where s.owner_id = v_uid))
  ) then
    raise exception 'Un remboursement est en cours. Attendez qu''il soit terminé avant de supprimer votre compte.' using errcode = 'P0001';
  end if;

  -- Argent du vendeur (paiements réels) : à retirer avant de partir.
  select coalesce(sum(w.earned - w.withdrawn - w.in_progress), 0), coalesce(sum(w.in_progress), 0)
    into v_available, v_in_progress
    from public.stores s
    cross join lateral private.wallet_amounts(s.id, 'live') w
   where s.owner_id = v_uid;
  if v_in_progress > 0 then
    raise exception 'Un retrait est en cours. Attendez qu''il soit terminé avant de supprimer votre compte.' using errcode = 'P0001';
  end if;
  if v_available >= 100 then
    raise exception 'Il reste % FCFA dans votre portefeuille. Retirez-les avant de supprimer votre compte.', to_char(v_available, 'FM999G999G999') using errcode = 'P0001';
  end if;

  -- Achats terminés : le vendeur garde la trace de la vente, sans données personnelles.
  update public.orders
     set delivery_name = 'Compte supprimé', delivery_phone = null, delivery_address = null, note = null
   where buyer_id = v_uid;

  -- Boutiques du compte : ventes terminées, puis la boutique et tout ce qui en dépend.
  -- Les retraits déjà faits restent enregistrés (store_id devient vide).
  delete from public.orders where store_id in (select s.id from public.stores s where s.owner_id = v_uid);
  delete from public.stores where owner_id = v_uid;

  delete from auth.users where id = v_uid;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
