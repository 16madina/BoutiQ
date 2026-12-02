/**
 * Connexion avec Google ou Apple (Supabase Auth, fournisseurs OAuth).
 *
 * - Sur le site : la page part chez Google / Apple puis revient sur boutiq.pro/auth-callback.
 * - Sur téléphone : une fenêtre de navigation s'ouvre dans l'app, puis revient sur boutiq://auth-callback.
 *
 * Compte anonyme déjà utilisé sur l'appareil (panier, boutique…) : on RATTACHE le compte Google/Apple
 * (linkIdentity) pour tout garder. Si ce compte Google/Apple existe déjà, on s'y connecte simplement.
 * Prérequis Supabase : fournisseurs Google et Apple activés, « Manual linking » autorisé,
 * adresses de retour boutiq.pro/** et boutiq://** autorisées.
 */
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { recordConsent } from '@/api/authAccount';
import { pullProfile } from '@/api/account';
import { useBlocks } from '@/api/safety';
import { pullSellerData } from '@/api/sellerSync';
import { pullShopData } from '@/api/shopSync';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/store/useAuth';

export type SocialProvider = 'google' | 'apple';
export const PROVIDER_LABEL: Record<SocialProvider, string> = { google: 'Google', apple: 'Apple' };

WebBrowser.maybeCompleteAuthSession();

/** Adresse de retour après Google / Apple. */
export function callbackUrl() {
  // Téléphone : toujours l'adresse de l'app (boutiq://), autorisée dans Supabase. Sur iPhone, la fenêtre
  // de connexion la capte même dans Expo Go (dont l'adresse exp://… est refusée par Supabase).
  return Platform.OS === 'web' ? `${window.location.origin}/auth-callback` : 'boutiq://auth-callback';
}

// Mémorisé pendant l'aller-retour (le site quitte la page) : accord 18 ans coché, page où revenir.
const PENDING = 'boutiq.social.pending';
// nonce : valeur d'origine du nonce envoyé à Google (connexion Google du site, sans passer par Supabase).
type Pending = { provider: SocialProvider; consent: boolean; next?: string; nonce?: string };
export function savePending(p: Pending) {
  try {
    if (Platform.OS === 'web') window.sessionStorage.setItem(PENDING, JSON.stringify(p));
  } catch {}
  memo = p;
}
let memo: Pending | null = null;
export function takePending(): Pending | null {
  let p = memo;
  try {
    if (!p && Platform.OS === 'web') p = JSON.parse(window.sessionStorage.getItem(PENDING) ?? 'null');
    if (Platform.OS === 'web') window.sessionStorage.removeItem(PENDING);
  } catch {}
  memo = null;
  return p;
}

/** Paramètres renvoyés par Supabase (après « # » ou « ? »). */
function params(url: string) {
  const out = new URLSearchParams();
  const [, query = ''] = url.split('?');
  const [, hash = ''] = url.split('#');
  for (const part of [query.split('#')[0], hash]) new URLSearchParams(part).forEach((v, k) => out.set(k, v));
  return out;
}

async function startUrl(provider: SocialProvider, link: boolean) {
  if (!supabase) throw new Error('Connexion indisponible.');
  const options = { redirectTo: callbackUrl(), skipBrowserRedirect: true, queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined };
  const { data, error } = link ? await supabase.auth.linkIdentity({ provider, options }) : await supabase.auth.signInWithOAuth({ provider, options });
  if (error || !data?.url) throw new Error(error?.message ?? 'Connexion impossible.');
  return data.url;
}

/**
 * Lance la connexion. Sur le site, la page part chez Google/Apple (la suite se passe dans auth-callback).
 * Sur téléphone, attend le retour et renvoie vrai si la personne est connectée.
 */
export async function signInWithProvider(provider: SocialProvider, opts: { consent: boolean; next?: string; forceSignIn?: boolean }): Promise<boolean> {
  if (!supabase) throw new Error('Connexion indisponible.');
  const { data: current } = await supabase.auth.getSession();
  const link = !opts.forceSignIn && !!current.session?.user.is_anonymous;
  savePending({ provider, consent: opts.consent, next: opts.next });
  let url = await startUrl(provider, link);

  if (Platform.OS === 'web') {
    window.location.assign(url);
    return false;
  }
  let result = await WebBrowser.openAuthSessionAsync(url, callbackUrl());
  if (result.type !== 'success') return false;
  // Ce compte Google/Apple existe déjà : on s'y connecte au lieu de le rattacher.
  if (link && params(result.url).get('error_code') === 'identity_already_exists') {
    url = await startUrl(provider, false);
    result = await WebBrowser.openAuthSessionAsync(url, callbackUrl());
    if (result.type !== 'success') return false;
  }
  memo = null;
  return finishFromUrl(result.url, opts.consent);
}

/** Termine la connexion à partir de l'adresse de retour (jetons ou code). Renvoie vrai si connecté. */
export async function finishFromUrl(url: string, consent = false): Promise<boolean> {
  if (!supabase) return false;
  const p = params(url);
  const err = p.get('error_description') || p.get('error');
  if (err) throw new Error(friendly(p.get('error_code'), err));
  const access = p.get('access_token');
  const refresh = p.get('refresh_token');
  const code = p.get('code');
  if (access && refresh) {
    const { error } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh });
    if (error) throw new Error('Connexion impossible. Réessayez.');
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw new Error('Connexion impossible. Réessayez.');
  } else {
    return false;
  }
  await afterSignIn(consent);
  return true;
}

/** Erreur « compte déjà utilisé » dans l'adresse de retour (le site relance alors une connexion simple). */
export function alreadyExists(url: string) {
  return params(url).get('error_code') === 'identity_already_exists';
}

/** Une fois connecté : session gardée, accord 18 ans enregistré, données du compte relues. */
export async function afterSignIn(consent: boolean) {
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return;
  useAuth.getState().setSession({ userId: user.id, email: user.email ?? undefined, phone: user.phone || undefined, signedInAt: new Date().toISOString() });
  if (consent && !user.user_metadata?.adult_confirmed) await recordConsent();
  await Promise.allSettled([pullSellerData(), pullProfile(), pullShopData(), useBlocks.getState().refresh()]);
}

function friendly(code: string | null, raw: string) {
  if (code === 'identity_already_exists') return 'Ce compte est déjà utilisé. Touchez à nouveau le bouton pour vous y connecter.';
  if (/provider is not enabled|unsupported provider/i.test(raw)) return 'Cette connexion n’est pas encore activée. Utilisez votre e-mail pour le moment.';
  if (/manual linking/i.test(raw)) return 'Connexion indisponible pour le moment. Réessayez dans un instant.';
  return 'La connexion n’a pas abouti. Réessayez.';
}
