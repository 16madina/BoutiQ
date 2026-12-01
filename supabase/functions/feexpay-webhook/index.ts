// Avis de FeexPay (webhook) : un paiement ou un retrait vient de réussir ou d'échouer.
// Sécurité : signature HMAC vérifiée si FEEXPAY_WEBHOOK_SECRET est renseigné, et dans tous les cas
// le statut est relu chez FeexPay avant de toucher à la base. Un faux avis ne peut donc rien valider.
import { db, json, refreshPayin, refreshPayout } from '../_shared/feexpay.ts';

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
  if (!SECRET) return true;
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
  const event = req.headers.get('x-feexpay-event') ?? '';
  const isPayout = event.startsWith('payout') || /retrait|payout|d[ée]p[oô]t/i.test(String(payload.type ?? ''));

  if (!isPayout) {
    let q = db.from('payins').select('id, provider_ref, status');
    q = ref ? q.eq('provider_ref', ref) : q.eq('id', callback);
    const { data: p } = await q.maybeSingle();
    if (p) return json({ ok: true, status: await refreshPayin(p) });
  }
  {
    let q = db.from('seller_payouts').select('id, provider_ref, status');
    q = ref ? q.eq('provider_ref', ref) : q.eq('id', callback);
    const { data: po } = await q.maybeSingle();
    if (po) {
      // Retrait resté « en attente » (réponse perdue) mais bien reçu par FeexPay : on le rattache à sa référence.
      if (po.status === 'pending' && ref) {
        await db.rpc('mark_seller_payout_processing', { p_payout_id: po.id, p_ref: ref });
        return json({ ok: true, status: await refreshPayout({ ...po, provider_ref: ref, status: 'processing' }) });
      }
      return json({ ok: true, status: await refreshPayout(po) });
    }
  }
  // Avis d'une autre application sur le même compte FeexPay : ignoré.
  return json({ ok: true, ignored: true });
});
