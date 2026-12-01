// Paiements BoutiQ via FeexPay : payer une commande (Mobile Money), suivre le paiement,
// retirer l'argent du portefeuille vendeur vers son Mobile Money.
// Tant que les vrais paiements ne sont pas ouverts (app_config « payments ».live_enabled), seules les clés de test passent.
import { CHANNELS, cors, db, ENV, feex, feexCountry, HAS_RELAY, json, KEY, normPhone, paymentsSettings, refreshPayin, refreshPayout, SHOP } from '../_shared/feexpay.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? '');
  const settings = await paymentsSettings();
  const configured = !!(KEY && SHOP);

  // État du service, sans connexion : l'application l'utilise pour afficher ou non le paiement en ligne.
  if (action === 'env') {
    return json({ configured, env: ENV, live_enabled: settings.liveEnabled, available: configured && (ENV === 'test' || settings.liveEnabled), relay: HAS_RELAY, payout_fee_rate: settings.payoutFeeRate, channels: Object.entries(CHANNELS).map(([id, c]) => ({ id, label: c.label, country: c.country, payin: !!c.payin, payout: !!c.payout })) });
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
    const total = payable.reduce((n, o) => n + Number(o.total), 0);
    if (total < 100) return json({ error: 'amount_too_low' }, 400);
    if (total > 2_000_000) return json({ error: 'amount_too_high' }, 400);

    const { data: payin, error } = await db.from('payins').insert({ buyer_id: user.id, total, channel, phone, environment: ENV }).select('id').single();
    if (error || !payin) return json({ error: 'db_error' }, 500);
    await db.from('orders').update({ payin_id: payin.id }).in('id', ids);

    const r = await feex(`/transactions/public/requesttopay/${ch.payin}`, {
      method: 'POST',
      body: { shop: SHOP, amount: total, phoneNumber: Number(phone), description: 'Commande BoutiQ', callback_info: payin.id },
    });
    const ref = (r.data?.reference ?? r.data?.order_id ?? null) as string | null;
    if (!ref) {
      const reason = String(r.data?.code ?? r.data?.message ?? `HTTP ${r.status}`);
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
      return json({ error: /Solde insuffisant/.test(msg) ? 'insufficient_balance' : /minimum/.test(msg) ? 'amount_too_low' : /introuvable/.test(msg) ? 'forbidden' : 'db_error' }, 400);
    }

    const r = await feex(`/payouts/public/${ch.payout}`, {
      method: 'POST',
      body: { shop: SHOP, amount: amount - fee, phoneNumber: Number(phone), motif: 'Retrait BoutiQ', callback_info: payoutId, ...(ch.network ? { network: ch.network } : {}) },
    });
    const ref = (r.data?.reference ?? null) as string | null;
    const st = String(r.data?.status ?? '').toUpperCase();
    if (st === 'SUCCESSFUL') {
      await db.rpc('settle_seller_payout', { p_payout_id: payoutId, p_ok: true, p_ref: ref, p_error: null });
      return json({ payout_id: payoutId, status: 'paid' });
    }
    if (!ref || st === 'FAILED') {
      const reason = String(r.data?.reason ?? r.data?.code ?? r.data?.message ?? `HTTP ${r.status}`);
      await db.rpc('settle_seller_payout', { p_payout_id: payoutId, p_ok: false, p_ref: ref, p_error: reason });
      return json({ payout_id: payoutId, status: 'failed', reason });
    }
    await db.rpc('mark_seller_payout_processing', { p_payout_id: payoutId, p_ref: ref });
    return json({ payout_id: payoutId, status: 'processing' });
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
