// Outils communs aux fonctions FeexPay de BoutiQ (paiements, retraits, avis de paiement).
// Les clés restent ici, côté serveur : elles ne vont jamais dans l'application.
import { createClient } from 'npm:@supabase/supabase-js@2';

export const KEY = (Deno.env.get('FEEXPAY_API_KEY') ?? '').trim();
export const SHOP = (Deno.env.get('FEEXPAY_SHOP_ID') ?? '').trim();
// Clés de test FeexPay : elles commencent par « test ».
export const ENV: 'test' | 'live' = /^test/i.test(KEY) ? 'test' : 'live';
const API = KEY.startsWith('test_') ? 'https://sandbox-api.feexpay.me/api' : 'https://api-v2.feexpay.me/api';

// Relais à adresse IP fixe : FeexPay n'accepte les retraits (payouts) que depuis des IP déclarées.
// Un relais principal (FEEXPAY_RELAY_URL / FEEXPAY_RELAY_SECRET) et, en option, un relais de secours
// (FEEXPAY_RELAY_URL_2 / FEEXPAY_RELAY_SECRET_2, même secret par défaut). Le premier qui répond est utilisé.
type Relay = { url: string; secret: string };
const env = (k: string) => (Deno.env.get(k) ?? '').trim();
const RELAYS: Relay[] = [
  { url: env('FEEXPAY_RELAY_URL'), secret: env('FEEXPAY_RELAY_SECRET') },
  { url: env('FEEXPAY_RELAY_URL_2'), secret: env('FEEXPAY_RELAY_SECRET_2') || env('FEEXPAY_RELAY_SECRET') },
]
  .map((r) => ({ ...r, url: r.url.replace(/\/+$/, '') }))
  .filter((r) => r.url && r.secret);
export const HAS_RELAY = RELAYS.length > 0;
export const RELAY_COUNT = RELAYS.length;

async function relayUp(r: Relay) {
  try {
    const res = await fetch(`${r.url}/health`, { signal: AbortSignal.timeout(4_000) });
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}

/** État de chaque relais (pour la surveillance toutes les 5 minutes). */
export const relayHealth = () => Promise.all(RELAYS.map(async (r, i) => ({ relay: i + 1, ok: await relayUp(r) })));

async function pickRelay() {
  for (const r of RELAYS) if (await relayUp(r)) return r;
  return null;
}

export const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

/** Pays FeexPay : indicatif et longueur d'un numéro local. */
export const COUNTRIES: Record<string, { dial: string; digits: number }> = {
  CI: { dial: '225', digits: 10 },
  SN: { dial: '221', digits: 9 },
  BJ: { dial: '229', digits: 10 },
  TG: { dial: '228', digits: 8 },
  BF: { dial: '226', digits: 8 },
  CG: { dial: '242', digits: 9 },
};

/**
 * Réseaux branchés (documentation FeexPay API V2).
 * payin : chemin de /transactions/public/requesttopay/… ; payout : chemin de /payouts/public/… (+ « network » si demandé).
 * Pas encore proposés : Orange Burkina (code OTP), BMO et Coris Bénin, Nigeria (naira, virement bancaire).
 */
export const CHANNELS: Record<string, { label: string; country: string; payin?: string; payout?: string; network?: string }> = {
  wave_ci: { label: 'Wave', country: 'CI', payin: 'wave_ci', payout: 'wave_ci' },
  orange_ci: { label: 'Orange Money', country: 'CI', payin: 'orange_ci', payout: 'orange_ci' },
  mtn_ci: { label: 'MTN MoMo', country: 'CI', payin: 'mtn_ci', payout: 'mtn_ci' },
  moov_ci: { label: 'Moov Money', country: 'CI', payin: 'moov_ci', payout: 'moov_ci' },
  djamo_ci: { label: 'Djamo', country: 'CI', payin: 'djamo_ci', payout: 'djamo_ci' },
  wave_sn: { label: 'Wave', country: 'SN', payin: 'wave_sn', payout: 'wave_sn' },
  orange_sn: { label: 'Orange Money', country: 'SN', payin: 'orange_sn', payout: 'orange_sn' },
  free_sn: { label: 'Free Money', country: 'SN', payin: 'free_sn', payout: 'free_sn' },
  mtn_bj: { label: 'MTN MoMo', country: 'BJ', payin: 'mtn', payout: 'transfer/global', network: 'MTN' },
  moov_bj: { label: 'Moov Money', country: 'BJ', payin: 'moov', payout: 'transfer/global', network: 'MOOV' },
  celtiis_bj: { label: 'Celtiis Cash', country: 'BJ', payin: 'celtiis_bj', payout: 'celtiis_bj', network: 'CELTIIS BJ' },
  togocom_tg: { label: 'T-Money', country: 'TG', payin: 'togocom_tg', payout: 'togo', network: 'TOGOCOM TG' },
  moov_tg: { label: 'Flooz (Moov)', country: 'TG', payin: 'moov_tg', payout: 'togo', network: 'MOOV TG' },
  wave_bf: { label: 'Wave', country: 'BF', payin: 'wave_bf' },
  moov_bf: { label: 'Moov Money', country: 'BF', payin: 'moov_bf', payout: 'moov_bf' },
  mtn_cg: { label: 'MTN MoMo', country: 'CG', payin: 'mtn_cg', payout: 'mtn_cg' },
};

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'").trim().toLowerCase();
const NAMES: Record<string, string> = {
  "cote d'ivoire": 'CI', ci: 'CI', senegal: 'SN', sn: 'SN', benin: 'BJ', bj: 'BJ', togo: 'TG', tg: 'TG',
  'burkina faso': 'BF', bf: 'BF', 'congo-brazzaville': 'CG', congo: 'CG', 'republique du congo': 'CG', cg: 'CG',
};
/** Code pays FeexPay d'une boutique (« Sénégal » → « SN »), ou null si le pays n'est pas couvert. */
export const feexCountry = (name: unknown) => NAMES[fold(String(name ?? ''))] ?? null;

/** « 07 07 00 00 00 » (Côte d'Ivoire) → « 2250707000000 ». Null si la longueur ne correspond pas au pays. */
export function normPhone(p: unknown, country: string) {
  const c = COUNTRIES[country];
  if (!c) return null;
  let s = String(p ?? '').replace(/[^\d]/g, '').replace(/^00/, '');
  if (s.length === c.digits) s = c.dial + s;
  return s.length === c.dial.length + c.digits && s.startsWith(c.dial) ? s : null;
}

export type FeexResult = { ok: boolean; status: number; data: Record<string, unknown>; relayDown?: boolean };

export async function feex(path: string, init?: { method?: string; body?: unknown; idempotencyKey?: string }): Promise<FeexResult> {
  const headers: Record<string, string> = { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
  // Clé anti-doublon FeexPay : renvoyer la même requête ne crée jamais une deuxième transaction.
  if (init?.idempotencyKey) headers['Idempotency-Key'] = init.idempotencyKey;
  let base = API;
  if (ENV === 'live' && HAS_RELAY && path.startsWith('/payouts/')) {
    const relay = await pickRelay();
    if (!relay) return { ok: false, status: 0, relayDown: true, data: { message: 'relay_down' } };
    base = `${relay.url}/api`;
    headers['X-Kotiz-Relay'] = relay.secret;
  }
  try {
    const res = await fetch(`${base}${path}`, {
      method: init?.method ?? 'GET',
      headers,
      body: init?.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(25_000),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data: data as Record<string, unknown> };
  } catch (e) {
    return { ok: false, status: 0, data: { message: (e as Error).message } as Record<string, unknown> };
  }
}

export async function paymentsSettings() {
  const { data } = await db.from('app_config').select('value').eq('key', 'payments').maybeSingle();
  const v = (data?.value ?? {}) as { live_enabled?: boolean; payout_fee_rate?: number };
  return { liveEnabled: v.live_enabled === true, payoutFeeRate: typeof v.payout_fee_rate === 'number' ? v.payout_fee_rate : 0.015 };
}

/** Relit le statut d'un paiement chez FeexPay (source de vérité) et met la base à jour. */
export async function refreshPayin(p: { id: string; provider_ref: string | null; status: string }) {
  if (p.status !== 'pending' || !p.provider_ref) return p.status;
  const r = await feex(`/transactions/public/single/status/${encodeURIComponent(p.provider_ref)}`);
  const st = String(r.data?.status ?? '').toUpperCase();
  if (st === 'SUCCESSFUL') {
    await db.rpc('confirm_online_payment', { p_payin_id: p.id });
    return 'succeeded';
  }
  if (st === 'FAILED') {
    await db.rpc('fail_online_payment', { p_payin_id: p.id, p_reason: String(r.data?.reason || 'FAILED') });
    return 'failed';
  }
  return 'pending';
}

/** Relit le statut d'un retrait chez FeexPay et met la base à jour. */
export async function refreshPayout(po: { id: string; provider_ref: string | null; status: string }) {
  if (po.status !== 'processing' || !po.provider_ref) return po.status;
  const r = await feex(`/payouts/status/public/${encodeURIComponent(po.provider_ref)}`);
  const st = String(r.data?.status ?? '').toUpperCase();
  if (st === 'SUCCESSFUL') {
    await db.rpc('settle_seller_payout', { p_payout_id: po.id, p_ok: true, p_ref: po.provider_ref, p_error: null });
    return 'paid';
  }
  if (st === 'FAILED') {
    await db.rpc('settle_seller_payout', { p_payout_id: po.id, p_ok: false, p_ref: po.provider_ref, p_error: String(r.data?.reason || 'FAILED') });
    return 'failed';
  }
  return 'processing';
}

/**
 * Envoi refusé AVANT d'atteindre FeexPay (relais arrêté, adresse IP refusée, trop de requêtes) :
 * on peut renvoyer sans risque. Délai dépassé ou erreur FeexPay (5xx, 408, 409…) : l'envoi a peut-être
 * été fait. On ne renvoie JAMAIS automatiquement (double paiement possible) : l'équipe vérifie.
 */
function safeToRetry(r: FeexResult) {
  return !!r.relayDown || [401, 403, 429].includes(r.status);
}

/**
 * Envoie (ou renvoie) un retrait vers le Mobile Money du vendeur.
 * Si l'envoi n'a pas pu partir, le retrait reste « en attente d'envoi » (l'argent reste réservé) et la
 * tâche planifiée le renvoie plus tard. Si la réponse est inconnue, l'équipe vérifie avant tout renvoi.
 */
export async function sendPayout(po: { id: string; amount: number; fee: number; channel: string; phone: string }): Promise<'paid' | 'processing' | 'failed' | 'queued'> {
  const ch = CHANNELS[po.channel];
  if (!ch?.payout) {
    await db.rpc('settle_seller_payout', { p_payout_id: po.id, p_ok: false, p_ref: null, p_error: 'invalid_channel' });
    return 'failed';
  }
  const { data: claimed } = await db.rpc('claim_payout_attempt', { p_payout_id: po.id });
  if (claimed !== true) return 'queued';

  const r = await feex(`/payouts/public/${ch.payout}`, {
    method: 'POST',
    idempotencyKey: po.id,
    body: { shop: SHOP, amount: po.amount - po.fee, phoneNumber: Number(po.phone), motif: 'Retrait BoutiQ', callback_info: po.id, ...(ch.network ? { network: ch.network } : {}) },
  });
  const ref = (r.data?.reference ?? null) as string | null;
  const st = String(r.data?.status ?? '').toUpperCase();
  if (ref && st === 'SUCCESSFUL') {
    await db.rpc('settle_seller_payout', { p_payout_id: po.id, p_ok: true, p_ref: ref, p_error: null });
    return 'paid';
  }
  if (ref && st === 'FAILED') {
    await db.rpc('settle_seller_payout', { p_payout_id: po.id, p_ok: false, p_ref: ref, p_error: String(r.data?.reason || 'FAILED') });
    return 'failed';
  }
  if (ref) {
    await db.rpc('mark_seller_payout_processing', { p_payout_id: po.id, p_ref: ref });
    return 'processing';
  }
  const reason = r.relayDown ? 'relay_down' : String(r.data?.code ?? r.data?.message ?? `HTTP ${r.status}`).slice(0, 200);
  // Pas parti (relais arrêté, IP refusée) : on garde le retrait et on réessaie plus tard.
  if (safeToRetry(r)) {
    await db.from('seller_payouts').update({ last_error: reason }).eq('id', po.id);
    return 'queued';
  }
  // Réponse inconnue (délai dépassé, erreur FeexPay) : peut-être déjà payé. L'équipe vérifie.
  if (r.status === 0 || r.status >= 500 || [408, 409, 425].includes(r.status)) {
    await db.rpc('flag_payout_review', { p_payout_id: po.id, p_reason: reason });
    return 'queued';
  }
  // Demande refusée par FeexPay (numéro, montant…) : le montant revient dans le portefeuille.
  await db.rpc('settle_seller_payout', { p_payout_id: po.id, p_ok: false, p_ref: null, p_error: reason });
  return 'failed';
}

/** Relit le statut d'un remboursement chez FeexPay et met la base à jour. */
export async function refreshRefund(rf: { id: string; provider_ref: string | null; status: string }) {
  if (rf.status !== 'processing' || !rf.provider_ref) return rf.status;
  const r = await feex(`/payouts/status/public/${encodeURIComponent(rf.provider_ref)}`);
  const st = String(r.data?.status ?? '').toUpperCase();
  if (st === 'SUCCESSFUL' || st === 'FAILED') {
    await db.rpc('settle_refund', { p_refund_id: rf.id, p_status: st === 'SUCCESSFUL' ? 'paid' : 'failed', p_ref: rf.provider_ref, p_error: st === 'FAILED' ? String(r.data?.reason || 'FAILED') : null });
    return st === 'SUCCESSFUL' ? 'paid' : 'failed';
  }
  return 'processing';
}

/**
 * Rembourse un client : envoie le montant sur le numéro Mobile Money qui a payé (même API que les retraits).
 * Mêmes règles que les retraits : pas de renvoi automatique si la réponse de FeexPay est inconnue.
 */
export async function sendRefund(rf: { id: string; amount: number; channel: string; phone: string }): Promise<'paid' | 'processing' | 'failed' | 'review'> {
  const ch = CHANNELS[rf.channel];
  if (!ch?.payout) {
    await db.rpc('settle_refund', { p_refund_id: rf.id, p_status: 'failed', p_ref: null, p_error: 'Ce réseau ne permet pas les remboursements : remboursez à la main.' });
    return 'failed';
  }
  const r = await feex(`/payouts/public/${ch.payout}`, {
    method: 'POST',
    idempotencyKey: `refund-${rf.id}`,
    body: { shop: SHOP, amount: rf.amount, phoneNumber: Number(rf.phone), motif: 'Remboursement BoutiQ', callback_info: rf.id, ...(ch.network ? { network: ch.network } : {}) },
  });
  const ref = (r.data?.reference ?? null) as string | null;
  const st = String(r.data?.status ?? '').toUpperCase();
  if (ref && (st === 'SUCCESSFUL' || st === 'FAILED')) {
    await db.rpc('settle_refund', { p_refund_id: rf.id, p_status: st === 'SUCCESSFUL' ? 'paid' : 'failed', p_ref: ref, p_error: st === 'FAILED' ? String(r.data?.reason || 'FAILED') : null });
    return st === 'SUCCESSFUL' ? 'paid' : 'failed';
  }
  if (ref) {
    await db.rpc('settle_refund', { p_refund_id: rf.id, p_status: 'processing', p_ref: ref, p_error: null });
    return 'processing';
  }
  const reason = r.relayDown ? 'relay_down' : String(r.data?.code ?? r.data?.message ?? `HTTP ${r.status}`).slice(0, 200);
  if (safeToRetry(r)) {
    // Rien n'est parti : le remboursement échoue proprement, l'équipe pourra le relancer.
    await db.rpc('settle_refund', { p_refund_id: rf.id, p_status: 'failed', p_ref: null, p_error: `Non envoyé (${reason}). Relancez plus tard.` });
    return 'failed';
  }
  if (r.status === 0 || r.status >= 500 || [408, 409, 425].includes(r.status)) {
    await db.rpc('settle_refund', { p_refund_id: rf.id, p_status: 'review', p_ref: null, p_error: reason });
    return 'review';
  }
  await db.rpc('settle_refund', { p_refund_id: rf.id, p_status: 'failed', p_ref: null, p_error: reason });
  return 'failed';
}

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
