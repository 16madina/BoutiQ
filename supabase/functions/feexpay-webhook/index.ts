// Avis de FeexPay (webhook) : un paiement, un retrait ou un remboursement vient de réussir ou d'échouer.
// Sécurité : sans FEEXPAY_WEBHOOK_SECRET, ou avec une signature HMAC fausse, l'avis est refusé (les paiements
// restent suivis par la tâche planifiée). Le statut est toujours relu chez FeexPay avant de toucher à la base.
import { db, json, refreshPayin, refreshPayout, refreshRefund } from '../_shared/feexpay.ts';

const SECRET = (Deno.env.get('FEEXPAY_WEBHOOK_SECRET') ?? '').trim();
const enc = new TextEncoder();

async function hmacHex(secret: string, data: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signatureOk(req: Request, raw: Uint8Array) {
  // Pas de clé : aucun avis n'est accepté (sinon n'importe qui pourrait en fabriquer).
  if (!SECRET) return false;
  const ts = req.headers.get('x-feexpay-timestamp') ?? '';
  const delivery = req.headers.get('x-feexpay-delivery-id') ?? '';
  const header = req.headers.get('x-feexpay-signature') ?? '';
  if (!ts || !delivery || !header) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > 300) return false;
  const prefix = enc.encode(`${ts}.${delivery}.`);
  const data = new Uint8Array(prefix.length + raw.length);
  data.set(prefix, 0);
  data.set(raw, prefix.length);
  const expected = await hmacHex(SECRET, data);
  return header.split(',').some((part) => {
    const [version, value] = part.trim().split('=');
    return version === 'v1' && !!value && safeEqual(value, expected);
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true });
  const raw = new Uint8Array(await req.arrayBuffer());
  if (!(await signatureOk(req, raw))) return json({ error: 'invalid_signature' }, 401);

  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return json({ error: 'invalid_body' }, 400);
  }
  const ref = String(payload.reference ?? '');
  const callback = String(payload.callback_info ?? '');
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const event = req.headers.get('x-feexpay-event') ?? '';
  const isPayout = event.startsWith('payout') || /retrait|payout|d[ée]p[oô]t/i.test(String(payload.type ?? ''));

  // Paiement du client : retrouvé par sa référence, sinon par notre identifiant (callback_info).
  if (!isPayout) {
    let p = ref ? (await db.from('payins').select('id, provider_ref, status').eq('provider_ref', ref).maybeSingle()).data : null;
    if (!p && UUID.test(callback)) {
      p = (await db.from('payins').select('id, provider_ref, status').eq('id', callback).maybeSingle()).data;
      // Demande partie mais réponse perdue : FeexPay (avis signé) donne la référence de CE paiement.
      if (p && !p.provider_ref && ref && p.status === 'pending') {
        await db.from('payins').update({ provider_ref: ref }).eq('id', p.id).is('provider_ref', null);
        p = { ...p, provider_ref: ref };
      }
    }
    if (p) return json({ ok: true, status: await refreshPayin(p) });
  }

  // Retrait d'un vendeur, ou remboursement d'un client (même API de transfert).
  for (const table of ['seller_payouts', 'refunds'] as const) {
    let po = ref ? (await db.from(table).select('id, provider_ref, status').eq('provider_ref', ref).maybeSingle()).data : null;
    if (!po && UUID.test(callback)) {
      po = (await db.from(table).select('id, provider_ref, status').eq('id', callback).maybeSingle()).data;
      // Envoi resté « en attente » (réponse perdue) : on le rattache à sa référence, uniquement pour CE retrait.
      if (po && po.status === 'pending' && ref) {
        if (table === 'seller_payouts') await db.rpc('mark_seller_payout_processing', { p_payout_id: po.id, p_ref: ref });
        else await db.rpc('settle_refund', { p_refund_id: po.id, p_status: 'processing', p_ref: ref, p_error: null });
        po = { ...po, provider_ref: ref, status: 'processing' };
      }
    }
    if (po) return json({ ok: true, status: table === 'seller_payouts' ? await refreshPayout(po) : await refreshRefund(po) });
  }
  // Avis d'une autre application sur le même compte FeexPay : ignoré.
  return json({ ok: true, ignored: true });
});
