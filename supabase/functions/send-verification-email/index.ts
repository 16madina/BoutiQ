// « Vérifier mon e-mail » : envoie à l'utilisateur connecté un lien de vérification, par Resend.
// Le lien ouvre https://boutiq.pro/verifier-email?token=… (page de l'application) qui appelle verify_email.
// Secrets : RESEND_API_KEY (obligatoire), EMAIL_FROM (facultatif, par défaut « BoutiQ <noreply@boutiq.pro> »).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { emailLayout, SITE } from '../_shared/email.ts';

const RESEND = (Deno.env.get('RESEND_API_KEY') ?? '').trim();
const FROM = (Deno.env.get('EMAIL_FROM') ?? '').trim() || 'BoutiQ <noreply@boutiq.pro>';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

function html(name: string, link: string) {
  return emailLayout({
    preheader: 'Confirmez votre adresse e-mail pour commencer sur BoutiQ.',
    name,
    title: 'Confirmez votre adresse e-mail',
    body: 'Bienvenue sur BoutiQ ! Confirmez votre adresse e-mail pour pouvoir commander, suivre vos achats et ouvrir votre boutique.',
    cta: 'Vérifier mon e-mail',
    link,
    note: 'Ce lien est valable 24 heures. Si vous n’avez pas créé de compte BoutiQ, ignorez simplement cet e-mail.',
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user || user.is_anonymous) return json({ error: 'unauthorized' }, 401);
  const email = (user.email ?? '').trim().toLowerCase();
  if (!email) return json({ error: 'no_email' }, 400);

  const { data: verified } = await db.rpc('email_verified_for', { p_user: user.id });
  if (verified === true) return json({ ok: true, already: true });

  if (!RESEND) return json({ error: 'email_not_configured' }, 503);

  const raw = crypto.getRandomValues(new Uint8Array(32));
  const secret = hex(raw);
  const hash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
  const { error } = await db.rpc('create_email_verification', { p_user: user.id, p_email: email, p_token_hash: hash });
  if (error) {
    const code = /too_soon/.test(error.message) ? 'too_soon' : /too_many/.test(error.message) ? 'too_many' : 'server';
    return json({ error: code }, code === 'server' ? 500 : 429);
  }

  const { data: profile } = await db.from('profiles').select('first_name, full_name').eq('id', user.id).maybeSingle();
  const name = (profile?.first_name || profile?.full_name || '').trim().split(/\s+/)[0] ?? '';
  const link = `${SITE}/verifier-email?token=${secret}`;

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      subject: 'Vérifiez votre adresse e-mail BoutiQ',
      html: html(name, link),
      text: `${name ? `Bonjour ${name},` : 'Bonjour,'}\n\nConfirmez votre adresse e-mail pour pouvoir commander et vendre sur BoutiQ :\n${link}\n\nCe lien est valable 24 heures.`,
    }),
  });
  if (!r.ok) {
    console.error('resend', r.status, await r.text().catch(() => ''));
    return json({ error: 'send_failed' }, 502);
  }
  return json({ ok: true, email });
});
