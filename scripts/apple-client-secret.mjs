#!/usr/bin/env node
// Code secret « Sign in with Apple » pour Supabase (Authentication → Providers → Apple → Secret Key).
// Apple limite ce code à 6 mois : relancer ce script et recoller le résultat avant l'expiration.
//
// Utilisation (sur votre ordinateur, la clé ne quitte jamais la machine) :
//   node scripts/apple-client-secret.mjs ~/Downloads/AuthKey_F835F6K745.p8
//
// Valeurs BoutiQ (non secrètes) : équipe Apple, identifiant de la clé, Services ID du site.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const TEAM_ID = '6XW2XM3NDF';
const KEY_ID = 'F835F6K745';
const CLIENT_ID = 'pro.boutiq.signin';

const file = process.argv[2];
if (!file) {
  console.error('Indiquez le fichier .p8, par exemple : node scripts/apple-client-secret.mjs ~/Downloads/AuthKey_F835F6K745.p8');
  process.exit(1);
}

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const exp = now + 180 * 24 * 3600 - 3600; // un peu moins de 6 mois

const header = b64({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' });
const payload = b64({ iss: TEAM_ID, iat: now, exp, aud: 'https://appleid.apple.com', sub: CLIENT_ID });
const key = createPrivateKey(readFileSync(file.replace(/^~/, process.env.HOME), 'utf8'));
const signature = sign('sha256', Buffer.from(`${header}.${payload}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');

console.log(`\nCode secret à coller dans Supabase (valable jusqu'au ${new Date(exp * 1000).toLocaleDateString('fr-FR')}) :\n`);
console.log(`${header}.${payload}.${signature}\n`);
