import { create } from 'zustand';

import { findCountry } from '@/data/countries';
import { ensureSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/**
 * Paiement en ligne et portefeuille des vendeurs, via FeexPay.
 * Tout passe par la fonction serveur « feexpay » : les clés ne sont jamais dans l'application.
 */

/* ------------------------------------------------ Moyens de paiement par pays */

/**
 * Où et comment on paie sur BoutiQ :
 * - Afrique de l'Ouest et centrale couverte par FeexPay : paiement Mobile Money dans l'app + retrait vers Mobile Money.
 * - Europe, Amérique du Nord… : carte bancaire et PayPal (Stripe Connect, PayPal Payouts), à venir.
 * - Partout ailleurs (Cameroun, Mali, Gabon…) : paiement à la livraison, directement au vendeur.
 * Doit suivre CHANNELS de supabase/functions/_shared/feexpay.ts et private.online_payment_country.
 */
export type PayChannel = string;

export interface PayChannelInfo {
  id: PayChannel;
  label: string;
  color: string;
  /** Code pays (ISO). */
  country: string;
  /** Le client peut payer avec. */
  payin: boolean;
  /** Le vendeur peut y retirer son argent. */
  payout: boolean;
}

const WAVE = '#1DC3F0';
const ORANGE = '#FF7900';
const MTN = '#FFCB05';
const MOOV = '#0066B3';

export const PAY_CHANNELS: PayChannelInfo[] = [
  // Côte d'Ivoire
  { id: 'wave_ci', label: 'Wave', color: WAVE, country: 'CI', payin: true, payout: true },
  { id: 'orange_ci', label: 'Orange Money', color: ORANGE, country: 'CI', payin: true, payout: true },
  { id: 'mtn_ci', label: 'MTN MoMo', color: MTN, country: 'CI', payin: true, payout: true },
  { id: 'moov_ci', label: 'Moov Money', color: MOOV, country: 'CI', payin: true, payout: true },
  { id: 'djamo_ci', label: 'Djamo', color: '#111111', country: 'CI', payin: true, payout: true },
  // Sénégal
  { id: 'wave_sn', label: 'Wave', color: WAVE, country: 'SN', payin: true, payout: true },
  { id: 'orange_sn', label: 'Orange Money', color: ORANGE, country: 'SN', payin: true, payout: true },
  { id: 'free_sn', label: 'Free Money', color: '#CD1F2D', country: 'SN', payin: true, payout: true },
  // Bénin
  { id: 'mtn_bj', label: 'MTN MoMo', color: MTN, country: 'BJ', payin: true, payout: true },
  { id: 'moov_bj', label: 'Moov Money', color: MOOV, country: 'BJ', payin: true, payout: true },
  { id: 'celtiis_bj', label: 'Celtiis Cash', color: '#00A651', country: 'BJ', payin: true, payout: true },
  // Togo
  { id: 'togocom_tg', label: 'T-Money (Yas)', color: '#FFD200', country: 'TG', payin: true, payout: true },
  { id: 'moov_tg', label: 'Flooz (Moov)', color: MOOV, country: 'TG', payin: true, payout: true },
  // Burkina Faso (Orange Money demande un code OTP : pas encore proposé)
  { id: 'wave_bf', label: 'Wave', color: WAVE, country: 'BF', payin: true, payout: false },
  { id: 'moov_bf', label: 'Moov Money', color: MOOV, country: 'BF', payin: true, payout: true },
  // Congo-Brazzaville
  { id: 'mtn_cg', label: 'MTN MoMo', color: MTN, country: 'CG', payin: true, payout: true },
];

/** Pays où FeexPay est branché, avec la longueur d'un numéro local. */
const FEEXPAY_COUNTRIES: Record<string, { digits: number; example: string }> = {
  CI: { digits: 10, example: '07 07 00 00 00' },
  SN: { digits: 9, example: '77 000 00 00' },
  BJ: { digits: 10, example: '01 66 00 00 00' },
  TG: { digits: 8, example: '90 00 00 00' },
  BF: { digits: 8, example: '70 00 00 00' },
  CG: { digits: 9, example: '06 600 00 00' },
};

/** Paiement par carte et PayPal prévu (Stripe Connect, PayPal Payouts) : pas encore branché. */
const CARD_COUNTRIES = new Set([
  'FR', 'BE', 'CH', 'LU', 'MC', 'DE', 'AT', 'NL', 'ES', 'PT', 'IT', 'IE', 'GB', 'DK', 'SE', 'NO', 'FI', 'PL', 'CZ', 'GR',
  'US', 'CA', 'AU', 'NZ', 'JP', 'SG', 'AE', 'GP', 'MQ', 'GF', 'RE', 'YT',
]);

export type PaymentProvider = 'feexpay' | 'card_soon' | 'cash_only';

export interface CountryPayments {
  /** Code ISO du pays (« CI »), si reconnu. */
  code?: string;
  provider: PaymentProvider;
  payinChannels: PayChannelInfo[];
  payoutChannels: PayChannelInfo[];
  /** Nombre de chiffres d'un numéro local (FeexPay). */
  digits?: number;
  dial?: string;
  example?: string;
}

/** Ce que permet le pays d'une boutique : Mobile Money (FeexPay), carte bientôt, ou paiement à la livraison. */
export function countryPayments(country?: string | null): CountryPayments {
  const c = findCountry(country);
  const code = c?.code;
  if (code && FEEXPAY_COUNTRIES[code]) {
    return {
      code,
      provider: 'feexpay',
      payinChannels: PAY_CHANNELS.filter((ch) => ch.country === code && ch.payin),
      payoutChannels: PAY_CHANNELS.filter((ch) => ch.country === code && ch.payout),
      digits: FEEXPAY_COUNTRIES[code].digits,
      dial: c.dial,
      example: FEEXPAY_COUNTRIES[code].example,
    };
  }
  return { code, provider: code && CARD_COUNTRIES.has(code) ? 'card_soon' : 'cash_only', payinChannels: [], payoutChannels: [] };
}

/** Le paiement en ligne Mobile Money est ouvert dans ce pays. */
export const onlinePaymentCountry = (country?: string | null) => countryPayments(country).provider === 'feexpay';

/** Le numéro a la bonne longueur pour ce pays (avec ou sans l'indicatif). */
export function mobileMoneyPhoneOk(p: CountryPayments, phone: string) {
  if (!p.digits || !p.dial) return false;
  const dial = p.dial.replace('+', '');
  let d = phone.replace(/\D/g, '').replace(/^00/, '');
  if (d.length === dial.length + p.digits && d.startsWith(dial)) d = d.slice(dial.length);
  return d.length === p.digits;
}

export const channelLabel = (id: string) => PAY_CHANNELS.find((c) => c.id === id)?.label ?? id;

export interface PaymentService {
  /** Le paiement en ligne peut être proposé (clés en place, mode test ou réel ouvert). */
  available: boolean;
  env: 'test' | 'live';
  payoutFeeRate: number;
}

const MESSAGES: Record<string, string> = {
  not_configured: 'Le paiement en ligne n’est pas encore activé.',
  live_disabled: 'Le paiement en ligne n’est pas encore ouvert.',
  unauthorized: 'Connectez-vous pour continuer.',
  invalid_phone: 'Vérifiez le numéro Mobile Money.',
  invalid_channel: 'Choisissez votre service Mobile Money.',
  channel_country: 'Ce service Mobile Money n’est pas disponible dans le pays de la boutique.',
  mixed_countries: 'Payez séparément les commandes de boutiques de pays différents.',
  orders_not_payable: 'Cette commande ne peut plus être payée.',
  amount_too_low: 'Le montant minimum est de 100 FCFA.',
  amount_too_high: 'Le montant maximum est de 2 000 000 FCFA.',
  insufficient_balance: 'Votre solde disponible est insuffisant.',
  forbidden: 'Action réservée à la boutique.',
  payment_in_progress: 'Un paiement est déjà en cours pour cette commande. Terminez-le dans votre application Mobile Money, ou patientez quelques minutes.',
  phone_not_store: 'Les retraits partent uniquement vers le numéro de votre boutique (celui donné à la vérification).',
  daily_limit: 'Limite de 3 retraits par jour atteinte. Réessayez demain.',
  store_not_allowed: 'Retrait impossible : votre boutique est suspendue ou pas encore vérifiée.',
  refund_in_progress: 'Un remboursement est déjà en cours pour cette commande.',
  not_refundable: 'Cette commande n’est plus à rembourser.',
  no_payin: 'Paiement introuvable : remboursez à la main puis marquez « Remboursé ».',
  wrong_env: 'Ce paiement a été fait en mode test : remboursez-le dans le mode test.',
};

function fail(error: unknown): never {
  const code = (error as { error?: string })?.error;
  throw new Error((code && MESSAGES[code]) || 'Action impossible pour le moment. Vérifiez votre connexion.');
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error(MESSAGES.not_configured);
  if (body.action !== 'env') await ensureSession();
  const { data, error } = await supabase.functions.invoke('feexpay', { body });
  if (error) {
    // Réponse d'erreur de la fonction : son corps porte le code (« invalid_phone »…).
    const context = (error as { context?: Response }).context;
    const payload = context && typeof context.json === 'function' ? await context.json().catch(() => null) : null;
    fail(payload);
  }
  if ((data as { error?: string })?.error) fail(data);
  return data as T;
}

export const usePaymentService = create<{ service: PaymentService | null; load: () => Promise<PaymentService | null> }>((set) => ({
  service: null,
  load: async () => {
    try {
      const r = await call<{ available: boolean; env: 'test' | 'live'; payout_fee_rate: number }>({ action: 'env' });
      const service = { available: !!r.available, env: r.env, payoutFeeRate: r.payout_fee_rate ?? 0.015 };
      set({ service });
      return service;
    } catch {
      set({ service: { available: false, env: 'live', payoutFeeRate: 0.015 } });
      return null;
    }
  },
}));

/* ------------------------------------------------------------- Client */

export interface PayResult {
  payinId: string;
  status: 'pending' | 'succeeded' | 'failed';
  /** Wave, Orange… : page de l'opérateur où le client valide le paiement. */
  paymentUrl?: string;
  reason?: string;
}

export async function payOrders(orderIds: string[], channel: PayChannel, phone: string, returnUrl?: string): Promise<PayResult> {
  const r = await call<{ payin_id: string; status: PayResult['status']; payment_url?: string | null; reason?: string }>({ action: 'pay', order_ids: orderIds, channel, phone, return_url: returnUrl });
  return { payinId: r.payin_id, status: r.status, paymentUrl: r.payment_url ?? undefined, reason: r.reason };
}

export async function payinStatus(payinId: string): Promise<{ status: PayResult['status']; reason?: string }> {
  const r = await call<{ status: PayResult['status']; reason?: string | null }>({ action: 'status', payin_id: payinId });
  return { status: r.status, reason: r.reason ?? undefined };
}

/* ------------------------------------------------------------ Vendeur */

export interface Wallet {
  /** Commandes payées, pas encore reçues par le client. */
  pending: number;
  /** Peut être retiré. */
  available: number;
  withdrawn: number;
  /** Retraits en cours d'envoi. */
  inProgress: number;
}

export async function fetchWallet(storeId: string, env: 'test' | 'live'): Promise<Wallet> {
  if (!supabase) return { pending: 0, available: 0, withdrawn: 0, inProgress: 0 };
  const { data, error } = await supabase.rpc('seller_wallet', { p_store_id: storeId, p_env: env });
  if (error) throw new Error('Portefeuille indisponible pour le moment.');
  const w = data?.[0];
  return { pending: Number(w?.pending ?? 0), available: Number(w?.available ?? 0), withdrawn: Number(w?.withdrawn ?? 0), inProgress: Number(w?.in_progress ?? 0) };
}

export interface Payout {
  id: string;
  amount: number;
  fee: number;
  channel: string;
  phone: string;
  status: 'pending' | 'processing' | 'paid' | 'failed';
  failureReason?: string;
  createdAt: string;
}

export async function fetchPayouts(storeId: string, env: 'test' | 'live'): Promise<Payout[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('seller_payouts')
    .select('id, amount, fee, channel, phone, status, failure_reason, created_at')
    .eq('store_id', storeId)
    .eq('environment', env)
    .order('created_at', { ascending: false })
    .limit(30);
  return (data ?? []).map((p) => ({ id: p.id, amount: p.amount, fee: p.fee, channel: p.channel, phone: p.phone, status: p.status, failureReason: p.failure_reason ?? undefined, createdAt: p.created_at }));
}

export async function withdraw(storeId: string, amount: number, channel: PayChannel, phone: string) {
  // « queued » : le relais ne répond pas, le retrait est gardé et part tout seul dès qu'il revient.
  return call<{ payout_id: string; status: 'paid' | 'processing' | 'failed' | 'queued'; reason?: string }>({ action: 'withdraw', store_id: storeId, amount, channel, phone });
}

/** Équipe BoutiQ : rembourse un client sur le numéro Mobile Money qui a payé. */
export async function refundOrder(orderId: string) {
  return call<{ refund_id: string; status: 'paid' | 'processing' | 'failed' | 'review' }>({ action: 'refund', order_id: orderId });
}

export async function syncPayouts() {
  return call<{ updated: number }>({ action: 'payouts_sync' }).catch(() => ({ updated: 0 }));
}

/* ------------------------------------------------- Historique du portefeuille */

export interface WalletEntry {
  id: string;
  kind: 'sale' | 'payout';
  /** Montant pour le vendeur : vente nette de commission (+), ou retrait envoyé (−). */
  amount: number;
  title: string;
  subtitle: string;
  date: string;
  /** Ton de l'étiquette : vente reçue, en attente, échec. */
  tone: 'in' | 'pending' | 'out' | 'failed';
  orderId?: string;
}

const SALE_LABEL: Record<string, { label: string; tone: WalletEntry['tone'] }> = {
  pending: { label: 'En attente de livraison', tone: 'pending' },
  confirmed: { label: 'En préparation', tone: 'pending' },
  shipped: { label: 'En cours de livraison', tone: 'pending' },
  delivered: { label: 'Commande livrée', tone: 'in' },
  cancelled: { label: 'Commande annulée', tone: 'failed' },
};

const PAYOUT_LABEL: Record<Payout['status'], string> = {
  pending: 'En attente d’envoi',
  processing: 'En cours d’envoi',
  paid: 'Envoyé',
  failed: 'Échoué · montant rendu',
};

/** Ventes payées en ligne et retraits, du plus récent au plus ancien. */
export async function fetchWalletHistory(storeId: string, env: 'test' | 'live', limit = 30): Promise<WalletEntry[]> {
  if (!supabase) return [];
  const [orders, payouts] = await Promise.all([
    supabase
      .from('orders')
      .select('id, total, commission, status, payment_status, paid_at, created_at')
      .eq('store_id', storeId)
      .eq('paid_env', env)
      .in('payment_status', ['paid', 'refund_due', 'refunded'])
      .order('paid_at', { ascending: false })
      .limit(limit),
    fetchPayouts(storeId, env),
  ]);
  const sales: WalletEntry[] = (orders.data ?? []).map((o) => {
    const meta = SALE_LABEL[o.status] ?? SALE_LABEL.pending;
    return {
      id: `o-${o.id}`,
      kind: 'sale',
      amount: Number(o.total) - Number(o.commission),
      title: `Vente n° ${o.id.slice(0, 8).toUpperCase()}`,
      subtitle: meta.label,
      date: o.paid_at ?? o.created_at,
      tone: meta.tone,
      orderId: o.id,
    };
  });
  const outs: WalletEntry[] = payouts.map((p) => ({
    id: `p-${p.id}`,
    kind: 'payout',
    amount: -(p.amount - p.fee),
    title: 'Retrait Mobile Money',
    subtitle: `${channelLabel(p.channel)} · ${PAYOUT_LABEL[p.status]}`,
    date: p.createdAt,
    tone: p.status === 'failed' ? 'failed' : 'out',
  }));
  return [...sales, ...outs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

/** « Aujourd’hui, 14:32 », « Hier, 19:07 », « 12 janv. 2025, 10:15 ». */
export function dayTime(iso: string) {
  const d = new Date(iso);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return `Aujourd’hui, ${hm}`;
  if (same(d, yesterday)) return `Hier, ${hm}`;
  const months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hm}`;
}
