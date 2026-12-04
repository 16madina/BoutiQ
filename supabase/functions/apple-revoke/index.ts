// Suppression d'un compte créé avec « Continuer avec Apple » : révoque l'accès chez Apple
// (règle App Store 5.1.1(v)). L'app envoie un code d'autorisation Apple tout frais ; on l'échange
// contre un jeton puis on demande à Apple de le révoquer.
// Secret : APPLE_PRIVATE_KEY (contenu du fichier AuthKey_F835F6K745.p8, clé « BoutiQ Sign in with Apple »).
import { createClient } from 'npm:@supabase/supabase-js@2';

const TEAM_ID = '6XW2XM3NDF'; // équipe Dee Digital
const KEY_ID = 'F835F6K745';
const CLIENT_ID = 'com.boutiq.app'; // connexion native sur iPhone
const PRIVATE_KEY = (Deno.env.get('APPLE_PRIVATE_KEY') ?? '').trim();
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const b64url = (bytes: Uint8Array | string) => {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let bin = '';
  for (const b of raw) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Secret client Apple (JWT ES256 valable 5 minutes), signé avec la clé .p8. */
async function clientSecret() {
  const pem = PRIVATE_KEY.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: KEY_ID }));
  const body = b64url(JSON.stringify({ iss: TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: CLIENT_ID }));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user || user.is_anonymous) return json({ error: 'unauthorized' }, 401);
  if (!user.identities?.some((i) => i.provider === 'apple')) return json({ ok: true, skipped: true });

  const body = await req.json().catch(() => ({}));
  const code = String(body.code ?? '');
  if (!code || code.length > 2000) return json({ error: 'missing_code' }, 400);
  if (!PRIVATE_KEY) return json({ error: 'not_configured' }, 503);

  try {
    const secret = await clientSecret();
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const t = await fetch('https://appleid.apple.com/auth/token', {
      method: 'POST',
      headers,
      body: form({ client_id: CLIENT_ID, client_secret: secret, code, grant_type: 'authorization_code' }),
    });
    const tokens = await t.json().catch(() => ({}));
    const revokeToken = tokens.refresh_token ?? tokens.access_token;
    if (!t.ok || !revokeToken) {
      console.error('apple token', t.status, tokens.error);
      return json({ error: 'apple_token' }, 502);
    }
    const r = await fetch('https://appleid.apple.com/auth/revoke', {
      method: 'POST',
      headers,
      body: form({
        client_id: CLIENT_ID,
        client_secret: secret,
        token: revokeToken,
        token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
      }),
    });
    if (!r.ok) {
      console.error('apple revoke', r.status, await r.text().catch(() => ''));
      return json({ error: 'apple_revoke' }, 502);
    }
    return json({ ok: true });
  } catch (e) {
    console.error('apple revoke', (e as Error).message);
    return json({ error: 'server' }, 500);
  }
});
