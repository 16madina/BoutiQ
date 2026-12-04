// Paiements BoutiQ via FeexPay : payer une commande (Mobile Money), suivre le paiement,
// retirer l'argent du portefeuille vendeur vers son Mobile Money.
// Tant que les vrais paiements ne sont pas ouverts (app_config « payments ».live_enabled), seules les clés de test passent.
import { CHANNELS, cors, db, ENV, feex, feexCountry, HAS_RELAY, json, KEY, normPhone, paymentsSettings, RELAY_COUNT, refreshPayin, refreshPayout, refreshRefund, relayHealth, sendPayout, sendRefund, SHOP } from '../_shared/feexpay.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** N'accepte qu'un retour vers BoutiQ (application, Expo en test, site en https ou en local), jamais vers un autre site. */
function safeReturnUrl(raw: unknown, payinId: string) {
  const v = String(raw ?? '').trim();
  if (!v || v.length > 300) return null;
  if (!/^(boutiq:\/\/|exps?:\/\/|https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/i.test(v)) return null;
  if (!/payment-return/.test(v)) return null;
  return `${v}${v.includes('?') ? '&' : '?'}payin=${encodeURIComponent(payinId)}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? '');
  const settings = await paymentsSettings();
  const configured = !!(KEY && SHOP);

  // État du service, sans connexion : l'application l'utilise pour afficher ou non le paiement en ligne.
  if (action === 'env') {
    return json({ configured, env: ENV, live_enabled: settings.liveEnabled, available: configured && (ENV === 'test' || settings.liveEnabled), relay: HAS_RELAY, relays: RELAY_COUNT, payout_fee_rate: settings.payoutFeeRate, channels: Object.entries(CHANNELS).map(([id, c]) => ({ id, label: c.label, country: c.country, payin: !!c.payin, payout: !!c.payout })) });
  }

  // Tâche planifiée (toutes les 5 minutes, base Supabase) : relance les retraits en attente,
  // suit les envois et les paiements, surveille le relais et prévient la modération en cas de panne.
  if (action === 'cron') {
    const { data: tokenOk } = await db.rpc('check_cron_token', { p_token: req.headers.get('x-cron-token') ?? '' });
    if (tokenOk !== true) return json({ error: 'unauthorized' }, 401);
    // Le relais est surveillé dès qu'il est renseigné, même avant les clés FeexPay (Kotiz l'utilise aussi).
    const health = HAS_RELAY ? await relayHealth() : [];
    const relayOk = health.length === 0 || health.some((h) => h.ok);
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

    const sent: string[] = [];
    if (!configured) {
      await db.rpc('relay_health_report', { p_ok: relayOk, p_stuck: 0, p_detail: JSON.stringify(health) });
      return json({ relay_ok: relayOk, relays: health, configured: false });
    }
    if (relayOk && (ENV === 'test' || settings.liveEnabled)) {
      const { data: queued } = await db.from('seller_payouts').select('id, amount, fee, channel, phone')
        .eq('status', 'pending').eq('environment', ENV).lt('created_at', ago(60_000)).order('created_at').limit(15);
      for (const po of queued ?? []) sent.push(await sendPayout(po));
    }
    const { data: processing } = await db.from('seller_payouts').select('id, provider_ref, status')
      .eq('status', 'processing').eq('environment', ENV).order('created_at').limit(15);
    for (const po of processing ?? []) await refreshPayout(po);
    const { data: payins } = await db.from('payins').select('id, provider_ref, status')
      .eq('status', 'pending').eq('environment', ENV).not('provider_ref', 'is', null)
      .lt('created_at', ago(2 * 60_000)).gt('created_at', ago(7 * 24 * 3600_000)).order('created_at').limit(15);
    for (const p of payins ?? []) await refreshPayin(p);
    // Paiements restés sans réponse de l'opérateur depuis 2 h : abandonnés (commande annulée, stock rendu).
    await db.rpc('expire_stale_payins');
    const { data: refunds } = await db.from('refunds').select('id, provider_ref, status')
      .eq('status', 'processing').eq('environment', ENV).limit(15);
    for (const rf of refunds ?? []) await refreshRefund(rf);
    const { count: stuck } = await db.from('seller_payouts').select('id', { count: 'exact', head: true })
      .eq('status', 'pending').eq('environment', ENV).lt('created_at', ago(30 * 60_000));

    await db.rpc('relay_health_report', { p_ok: relayOk, p_stuck: stuck ?? 0, p_detail: JSON.stringify(health) });
    return json({ relay_ok: relayOk, relays: health, payouts_sent: sent, processing: processing?.length ?? 0, payins: payins?.length ?? 0, stuck: stuck ?? 0 });
  }

  if (!configured) return json({ error: 'not_configured' }, 503);

  if (ENV === 'live' && !settings.liveEnabled) return json({ error: 'live_disabled' }, 403);

  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: 'unauthorized' }, 401);

  // Payer une ou plusieurs commandes du client (une par boutique), en une seule fois.
  if (action === 'pay') {
    const ids = Array.isArray(body.order_ids) ? body.order_ids.filter((x: unknown) => typeof x === 'string' && UUID.test(x)).slice(0, 20) : [];
    const channel = String(body.channel ?? '');
    const ch = CHANNELS[channel];
    if (!ids.length) return json({ error: 'invalid_orders' }, 400);
    if (!ch?.payin) return json({ error: 'invalid_channel' }, 400);
    const phone = normPhone(body.phone, ch.country);
    if (!phone) return json({ error: 'invalid_phone' }, 400);

    const { data: orders } = await db.from('orders').select('id, buyer_id, total, status, payment_method, payment_status, store:stores(country)').in('id', ids);
    const payable = (orders ?? []).filter((o) => o.buyer_id === user.id && o.payment_method === 'online' && o.payment_status === 'awaiting' && o.status === 'pending');
    if (payable.length !== ids.length) return json({ error: 'orders_not_payable' }, 400);
    // Le réseau doit être celui du pays des boutiques (FeexPay encaisse pays par pays).
    const countries = new Set(payable.map((o) => feexCountry((o.store as { country?: string } | null)?.country)));
    if (countries.size > 1) return json({ error: 'mixed_countries' }, 400);
    if (!countries.has(ch.country)) return json({ error: 'channel_country' }, 400);
    // Un paiement est déjà en cours pour ces commandes (double appui, nouvel essai) : on ne crée pas le second,
    // sinon le premier, s'il réussit, ne retrouverait plus ses commandes.
    const { data: running } = await db.from('orders').select('payin_id, payin:payins!inner(id, status)').in('id', ids).eq('payin.status', 'pending');
    if (running?.length) return json({ error: 'payment_in_progress', payin_id: running[0].payin_id }, 409);
    const total = payable.reduce((n, o) => n + Number(o.total), 0);
    if (total < 100) return json({ error: 'amount_too_low' }, 400);
    if (total > 2_000_000) return json({ error: 'amount_too_high' }, 400);

    const { data: payin, error } = await db.from('payins').insert({ buyer_id: user.id, total, channel, phone, environment: ENV }).select('id').single();
    if (error || !payin) return json({ error: 'db_error' }, 500);
    await db.from('orders').update({ payin_id: payin.id }).in('id', ids);

    // Adresse de retour après Wave / Orange : l'écran « paiement » de BoutiQ (application ou site), avec ?payin=….
    const returnUrl = safeReturnUrl(body.return_url, payin.id);
    const request = (withReturn: boolean) =>
      feex(`/transactions/public/requesttopay/${ch.payin}`, {
        method: 'POST',
        idempotencyKey: payin.id,
        body: {
          shop: SHOP, amount: total, phoneNumber: Number(phone), description: 'Commande BoutiQ', callback_info: payin.id,
          ...(withReturn && returnUrl ? { return_url: returnUrl, cancel_url: returnUrl } : {}),
        },
      });
    let r = await request(true);
    // Adresse de retour refusée par l'opérateur : on relance le paiement sans elle (la clé anti-doublon n'est pas consommée).
    if (returnUrl && !r.data?.reference && r.status >= 400 && r.status < 500 && ![401, 403, 409].includes(r.status)) r = await request(false);
    const ref = (r.data?.reference ?? r.data?.order_id ?? null) as string | null;
    if (!ref) {
      const reason = String(r.data?.code ?? r.data?.message ?? `HTTP ${r.status}`);
      // Réponse perdue (délai, erreur FeexPay) : la demande est peut-être partie. On attend l'avis de FeexPay
      // (rattaché par callback_info) ; sans nouvelles au bout de 2 h, la commande est annulée.
      if (r.status === 0 || r.status >= 500 || [408, 409, 425].includes(r.status)) {
        return json({ payin_id: payin.id, status: 'pending', total, env: ENV });
      }
      await db.rpc('fail_online_payment', { p_payin_id: payin.id, p_reason: reason });
      return json({ payin_id: payin.id, status: 'failed', reason, env: ENV });
    }
    const paymentUrl = (r.data?.payment_url ?? null) as string | null;
    await db.from('payins').update({ provider_ref: ref, payment_url: paymentUrl }).eq('id', payin.id);
    const st = String(r.data?.status ?? '').toUpperCase();
    let status = 'pending';
    if (st === 'SUCCESSFUL') {
      await db.rpc('confirm_online_payment', { p_payin_id: payin.id });
      status = 'succeeded';
    } else if (st === 'FAILED') {
      await db.rpc('fail_online_payment', { p_payin_id: payin.id, p_reason: String(r.data?.reason || 'FAILED') });
      status = 'failed';
    }
    return json({ payin_id: payin.id, status, payment_url: paymentUrl, total, env: ENV });
  }

  // Suivi d'un paiement du client.
  if (action === 'status') {
    const { data: p } = await db.from('payins').select('id, buyer_id, provider_ref, status, failure_reason').eq('id', body.payin_id).maybeSingle();
    if (!p || p.buyer_id !== user.id) return json({ error: 'not_found' }, 404);
    const status = await refreshPayin(p);
    const { data: after } = await db.from('payins').select('failure_reason').eq('id', p.id).maybeSingle();
    return json({ status, reason: status === 'failed' ? (after?.failure_reason ?? null) : null });
  }

  // Retrait : le vendeur envoie de l'argent de son portefeuille vers son Mobile Money.
  if (action === 'withdraw') {
    const storeId = String(body.store_id ?? '');
    const channel = String(body.channel ?? '');
    const ch = CHANNELS[channel];
    const amount = Math.round(Number(body.amount));
    if (!UUID.test(storeId)) return json({ error: 'invalid_store' }, 400);
    if (!ch?.payout) return json({ error: 'invalid_channel' }, 400);
    const phone = normPhone(body.phone, ch.country);
    if (!phone) return json({ error: 'invalid_phone' }, 400);
    if (!(amount >= 100)) return json({ error: 'amount_too_low' }, 400);
    if (amount > 2_000_000) return json({ error: 'amount_too_high' }, 400);
    const { data: store } = await db.from('stores').select('country').eq('id', storeId).maybeSingle();
    if (!store) return json({ error: 'forbidden' }, 403);
    if (feexCountry(store.country) !== ch.country) return json({ error: 'channel_country' }, 400);
    const fee = Math.ceil(amount * settings.payoutFeeRate);

    const { data: payoutId, error } = await db.rpc('create_seller_payout', {
      p_store_id: storeId, p_user: user.id, p_amount: amount, p_fee: fee, p_channel: channel, p_phone: phone, p_env: ENV,
    });
    if (error || !payoutId) {
      const msg = error?.message ?? '';
      return json({
        error: /Solde insuffisant/.test(msg) ? 'insufficient_balance'
          : /minimum/.test(msg) ? 'amount_too_low'
          : /introuvable/.test(msg) ? 'forbidden'
          : /numéro de la boutique/.test(msg) ? 'phone_not_store'
          : /3 retraits/.test(msg) ? 'daily_limit'
          : /suspendue|non vérifiée/.test(msg) ? 'store_not_allowed'
          : 'db_error',
      }, 400);
    }

    // Envoi vers le Mobile Money ; si le relais ne répond pas, le retrait part tout seul plus tard.
    const status = await sendPayout({ id: payoutId as string, amount, fee, channel, phone });
    return json({ payout_id: payoutId, status });
  }

  // Équipe BoutiQ : rembourse un client sur le numéro Mobile Money qui a payé.
  if (action === 'refund') {
    const { data: isAdmin } = await db.rpc('is_admin_user', { p_user: user.id });
    if (isAdmin !== true) return json({ error: 'forbidden' }, 403);
    const orderId = String(body.order_id ?? '');
    if (!UUID.test(orderId)) return json({ error: 'invalid_order' }, 400);
    // Paiement fait avec l'autre environnement (test / réel) : on ne rembourse pas avec ces clés-ci.
    const { data: ord } = await db.from('orders').select('paid_env').eq('id', orderId).maybeSingle();
    if (ord?.paid_env && ord.paid_env !== ENV) return json({ error: 'wrong_env' }, 400);
    const { data: rf, error } = await db.rpc('create_refund', { p_order_id: orderId, p_admin: user.id });
    if (error || !rf) {
      const msg = error?.message ?? '';
      return json({ error: /refund_in_progress/.test(msg) ? 'refund_in_progress' : /not_refundable/.test(msg) ? 'not_refundable' : /no_payin/.test(msg) ? 'no_payin' : 'db_error' }, 400);
    }
    const r = rf as { id: string; amount: number; channel: string; phone: string; env: string };
    const status = await sendRefund(r);
    return json({ refund_id: r.id, status });
  }

  // Met à jour les retraits encore en cours de la boutique.
  if (action === 'payouts_sync') {
    const { data: stores } = await db.from('stores').select('id').eq('owner_id', user.id);
    const storeIds = (stores ?? []).map((s) => s.id);
    if (!storeIds.length) return json({ updated: 0 });
    const { data: list } = await db.from('seller_payouts').select('id, provider_ref, status').in('store_id', storeIds).eq('status', 'processing').eq('environment', ENV).limit(20);
    const results = [];
    for (const po of list ?? []) results.push(await refreshPayout(po));
    return json({ updated: results.length, results });
  }

  return json({ error: 'unknown_action' }, 400);
});
