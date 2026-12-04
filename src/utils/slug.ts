import { useEffect, useState } from 'react';

import { STORES } from '@/data/demo';
import { supabase, supabaseEnabled } from '@/lib/supabase';

const RESERVED = new Set([
  'admin', 'api', 'app', 'www', 'mail', 'web', 'blog', 'shop', 'pro', 'aide', 'help', 'support', 'mymarket', 'boutiq', 'boutique', 'boutiques', 'store', 'stores',
  'confidentialite', 'conditions', 'cgu', 'privacy', 'privacy-policy', 'terms', 'suppression-compte', 'delete-account', 'account-deletion', 'contact',
  'seller', 'vendeur', 'login', 'auth', 'search', 'cart', 'panier', 'compte', 'account', 'settings',
]);

/** « Boutique Élégance CI » → « boutique-elegance-ci » */
export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' et ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

export type SlugCheck = { ok: true } | { ok: false; reason: string };

/**
 * Format et adresses réservées. Sans Supabase (démo), unicité vérifiée contre les boutiques de démo ;
 * sinon l'unicité se vérifie en ligne avec useOnlineSlug (RPC `is_slug_available` + contrainte UNIQUE).
 */
export function checkSlug(slug: string, ownSlug?: string): SlugCheck {
  if (slug.length < 3) return { ok: false, reason: 'Au moins 3 caractères' };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { ok: false, reason: 'Lettres, chiffres et tirets uniquement' };
  if (RESERVED.has(slug)) return { ok: false, reason: 'Cette adresse est réservée' };
  if (!supabaseEnabled && slug !== ownSlug && STORES.some((s) => s.id === slug || s.slug === slug)) {
    return { ok: false, reason: 'Déjà prise — essayez une variante' };
  }
  return { ok: true };
}

export function suggestSlug(base: string): string {
  for (let i = 2; i < 50; i++) {
    const candidate = `${base}-${i}`;
    if (checkSlug(candidate).ok) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Adresse libre en ligne ? null si la vérification est impossible (hors ligne, pas de session). */
export async function isSlugFreeOnline(slug: string): Promise<boolean | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('is_slug_available', { p_slug: slug });
  return error ? null : data === true;
}

/** Première variante libre en ligne (« ma-boutique-2 », « ma-boutique-3 »…). */
export async function freeSlugOnline(base: string): Promise<string | null> {
  const root = base.slice(0, 36).replace(/-+$/g, '');
  for (let i = 2; i < 8; i++) {
    const candidate = `${root}-${i}`;
    if (!checkSlug(candidate).ok) continue;
    const free = await isSlugFreeOnline(candidate);
    if (free === null) return null;
    if (free) return candidate;
  }
  return null;
}

export type OnlineSlug = 'checking' | 'free' | 'taken' | 'unknown';

/** Vérifie en ligne (après une courte pause de frappe) que l'adresse n'est pas déjà prise. */
export function useOnlineSlug(slug: string): OnlineSlug {
  const [state, setState] = useState<{ slug: string; result: OnlineSlug }>({ slug: '', result: 'unknown' });
  useEffect(() => {
    if (!supabaseEnabled || !checkSlug(slug).ok) return;
    let alive = true;
    const t = setTimeout(() => {
      isSlugFreeOnline(slug).then((free) => {
        if (alive) setState({ slug, result: free === null ? 'unknown' : free ? 'free' : 'taken' });
      });
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [slug]);
  if (!supabaseEnabled || !checkSlug(slug).ok) return 'unknown';
  return state.slug === slug ? state.result : 'checking';
}
