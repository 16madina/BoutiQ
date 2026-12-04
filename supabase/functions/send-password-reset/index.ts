// « Mot de passe oublié » : envoie par Resend un lien pour choisir un nouveau mot de passe.
// Le lien passe par Supabase puis ouvre https://boutiq.pro/nouveau-mot-de-passe (page de l'application).
// Répond toujours « ok » pour une adresse inconnue : on ne révèle pas qui a un compte.
// Secrets : RESEND_API_KEY (obligatoire), EMAIL_FROM (facultatif, par défaut « BoutiQ <noreply@boutiq.pro> »).
import { createClient } from 'npm:@supabase/supabase-js@2';

const RESEND = (Deno.env.get('RESEND_API_KEY') ?? '').trim();
const FROM = (Deno.env.get('EMAIL_FROM') ?? '').trim() || 'BoutiQ <noreply@boutiq.pro>';
const SITE = 'https://boutiq.pro';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function html(name: string, link: string) {
  const hello = name ? `Bonjour ${escape(name)},` : 'Bonjour,';
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#F7F1EA;font-family:Helvetica,Arial,sans-serif;color:#191919">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:20px;overflow:hidden">
<tr><td style="background:#1A100A;padding:28px;text-align:center">
<img src="${SITE}/site/logo.png" alt="BoutiQ" height="56" style="height:56px"></td></tr>
<tr><td style="padding:32px 28px">
<p style="font-size:17px;margin:0 0 14px">${hello}</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">Vous avez demandé à changer le mot de passe de votre compte BoutiQ. Touchez le bouton pour en choisir un nouveau.</p>
<p style="text-align:center;margin:0 0 26px"><a href="${link}" style="display:inline-block;background:#B87A3D;color:#FFFFFF;text-decoration:none;font-weight:bold;font-size:16px;padding:15px 30px;border-radius:999px">Choisir un nouveau mot de passe</a></p>
<p style="font-size:13px;line-height:1.5;color:#746B64;margin:0">Ce lien est valable 1 heure et ne sert qu’une fois. Si vous n’avez rien demandé, ignorez cet e-mail : votre mot de passe ne change pas.</p>
</td></tr>
<tr><td style="padding:0 28px 26px;font-size:12px;color:#9A9089">BoutiQ – Votre boutique. Votre univers.</td></tr>
</table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return json({ error: 'invalid_email' }, 400);
  if (!RESEND) return json({ error: 'email_not_configured' }, 503);

  const { data: allowed, error: limitError } = await db.rpc('note_password_reset', { p_email: email });
  if (limitError) return json({ error: 'server' }, 500);
  if (allowed !== 'ok') return json({ error: allowed }, 429);

  const { data, error } = await db.auth.admin.generateLink({
    type: 'recovery',
    email,
    options: { redirectTo: `${SITE}/nouveau-mot-de-passe` },
  });
  // Adresse inconnue : même réponse qu'en cas de succès.
  if (error || !data?.properties?.action_link) return json({ ok: true });

  const { data: profile } = await db.from('profiles').select('first_name, full_name').eq('id', data.user.id).maybeSingle();
  const name = (profile?.first_name || profile?.full_name || '').trim().split(/\s+/)[0] ?? '';
  const link = data.properties.action_link;

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      subject: 'Votre nouveau mot de passe BoutiQ',
      html: html(name, link),
      text: `${name ? `Bonjour ${name},` : 'Bonjour,'}\n\nPour choisir un nouveau mot de passe BoutiQ, ouvrez ce lien :\n${link}\n\nIl est valable 1 heure. Si vous n’avez rien demandé, ignorez cet e-mail.`,
    }),
  });
  if (!r.ok) {
    console.error('resend', r.status, await r.text().catch(() => ''));
    return json({ error: 'send_failed' }, 502);
  }
  return json({ ok: true });
});
