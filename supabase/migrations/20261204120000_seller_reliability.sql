-- Vendeur fiable (audit, étape 4).
--  1. Décisions de la modération selon l'état de la boutique :
--     approuver ou refuser une demande en attente ; suspendre une boutique (motif obligatoire) ;
--     réactiver une boutique suspendue. Une boutique refusée doit renvoyer sa demande.
--  2. Photos d'un produit remplacées en une seule transaction (plus de produit sans photo après une coupure).

create or replace function public.admin_review_store(p_store_id uuid, p_decision public.store_status, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_name text;
  v_status public.store_status;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'Réservé à la modération BoutiQ' using errcode = '42501';
  end if;
  select status, owner_id, name into v_status, v_owner, v_name from public.stores where id = p_store_id for update;
  if not found then
    raise exception 'Boutique introuvable';
  end if;

  if p_decision = 'verified' and v_status not in ('pending_review', 'suspended') then
    raise exception 'Seule une demande en attente ou une boutique suspendue peut être approuvée.';
  elsif p_decision = 'rejected' and v_status <> 'pending_review' then
    raise exception 'Seule une demande en attente peut être refusée.';
  elsif p_decision = 'suspended' and v_status = 'suspended' then
    raise exception 'Cette boutique est déjà suspendue.';
  elsif p_decision not in ('verified', 'rejected', 'suspended') then
    raise exception 'Décision invalide';
  end if;
  if p_decision in ('rejected', 'suspended') and v_reason is null then
    raise exception 'Indiquez le motif';
  end if;

  update public.stores
     set status = p_decision,
         rejection_reason = case when p_decision in ('rejected', 'suspended') then left(v_reason, 280) end,
         verified_at = case when p_decision = 'verified' then now() else verified_at end
   where id = p_store_id;

  insert into public.notifications (user_id, kind, title, body, store_id)
  values (
    v_owner,
    case p_decision when 'verified' then 'store_verified' when 'rejected' then 'store_rejected' else 'store_suspended' end,
    case p_decision
      when 'verified' then case when v_status = 'suspended' then 'Votre boutique est réactivée' else 'Votre boutique est vérifiée' end
      when 'rejected' then 'Votre boutique doit être corrigée'
      else 'Votre boutique est suspendue'
    end,
    case when p_decision = 'verified'
      then '« ' || v_name || ' » peut maintenant recevoir des commandes.'
      else left(v_reason, 200)
    end,
    p_store_id
  );
end;
$$;
revoke execute on function public.admin_review_store(uuid, public.store_status, text) from public, anon;
grant execute on function public.admin_review_store(uuid, public.store_status, text) to authenticated;

-- Photos du produit, dans l'ordre (6 au plus). Droits du vendeur appliqués (RLS).
create or replace function public.set_product_images(p_product_id uuid, p_images jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.products p where p.id = p_product_id and private.is_store_owner(p.store_id)) then
    raise exception 'Produit introuvable' using errcode = '42501';
  end if;
  delete from public.product_images where product_id = p_product_id;
  insert into public.product_images (product_id, path, width, height, position)
  select p_product_id, x->>'path', (x->>'width')::int, (x->>'height')::int, (t.ord - 1)::smallint
    from jsonb_array_elements(coalesce(p_images, '[]'::jsonb)) with ordinality as t(x, ord)
   where t.ord <= 6 and coalesce(x->>'path', '') <> '';
end;
$$;
revoke execute on function public.set_product_images(uuid, jsonb) from public, anon;
grant execute on function public.set_product_images(uuid, jsonb) to authenticated;
