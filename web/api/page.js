// Site boutiq.pro = l'application BoutiQ en version web (export Expo, servi par Vercel).
// Cette fonction ne sert que ce que l'app web ne sait pas faire seule :
//  - les liens de boutique <adresse>.boutiq.pro : les visiteurs sont envoyés vers
//    boutiq.pro/store/<adresse> (un seul site, donc un seul panier et une seule connexion) ;
//  - les aperçus WhatsApp, Facebook, etc. : leurs robots reçoivent une page avec nom, description
//    et photo de la boutique (balises Open Graph), qu'une app web ne peut pas leur donner ;
//  - les pages légales (boutiq.pro/confidentialite, /conditions, /suppression-compte, /aide).
// Données : fonction Supabase « store-public » (lecture seule, aucune clé ici).

import { readFileSync } from 'node:fs';

// Textes légaux partagés avec l'app (inclus dans la fonction par vercel.json → includeFiles).
const legal = JSON.parse(readFileSync(new URL('../content/legal.json', import.meta.url), 'utf8'));

const ROOT = 'boutiq.pro';
const DATA = 'https://ddfnbjdsszopriydvhaf.supabase.co/functions/v1/store-public';
const RESERVED = new Set(['www', 'app', 'api', 'admin', 'mail', 'aide', 'help', 'support']);

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const currencyFor = (country) =>
  String(country ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().startsWith('guinee') ? 'GNF' : 'FCFA';
const price = (n, cur) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${cur}`;

/** Adresse de boutique demandée : sous-domaine (chezaicha.boutiq.pro) ou boutiq.pro/store/chezaicha. */
function requestedSlug(host, path) {
  const h = host.split(':')[0].toLowerCase();
  if (h.endsWith(`.${ROOT}`)) {
    const sub = h.slice(0, -ROOT.length - 1);
    if (sub && !sub.includes('.') && !RESERVED.has(sub)) return sub;
  }
  const [first, second] = (path || '').split('/').filter(Boolean);
  return first === 'store' && second ? decodeURIComponent(second).toLowerCase() : null;
}

/** Robots qui fabriquent les aperçus de liens (WhatsApp, Facebook, X, Telegram…) et moteurs de recherche. */
const BOT = /whatsapp|facebookexternalhit|facebot|meta-externalagent|twitterbot|telegrambot|slackbot|linkedinbot|discordbot|skypeuripreview|pinterest|snapchat|googlebot|bingbot|applebot|yandex|duckduckbot|embedly|vkshare|redditbot/i;

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:#FAF6F0;--card:#fff;--ink:#1F1712;--muted:#7A6A5C;--line:#EADFD2;--accent:#B87A3D}
html{color-scheme:light}
body{background:var(--bg);color:var(--ink);font-family:'DM Sans',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
img{display:block;max-width:100%}
.wrap{max-width:1040px;margin:0 auto;padding:0 16px}
.top{position:sticky;top:0;z-index:5;background:rgba(250,246,240,.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;height:58px}
.top img{height:30px;width:auto}
.pill{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 18px;border-radius:999px;background:var(--ink);color:#fff;font-weight:600;font-size:14px;border:0;cursor:pointer}
.pill.light{background:#fff;color:var(--ink);border:1px solid var(--line)}
.pill.wa{background:#25D366;color:#fff}
.serif{font-family:'Fraunces',Georgia,serif}
footer{margin:48px 0 0;padding:28px 0 40px;border-top:1px solid var(--line);color:var(--muted);font-size:14px;text-align:center}
footer a{color:var(--ink);font-weight:600}
footer .legal{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 18px;margin-top:12px}
footer .legal a{color:var(--muted);font-weight:500}
`;

function layout({ title, description, image, url, body, accent = '#B87A3D', status = 200 }) {
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#FAF6F0">
<link rel="icon" href="https://${ROOT}/site/favicon.png">
<link rel="apple-touch-icon" href="https://${ROOT}/site/icon-512.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="BoutiQ">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:locale" content="fr_FR">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${esc(url)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,600;9..144,700&display=swap" rel="stylesheet">
<style>${BASE_CSS}:root{--accent:${/^#[0-9a-f]{3,8}$/i.test(accent) ? accent : '#B87A3D'}}</style>
</head>
<body>
${body}
</body>
</html>`;
  return { status, html };
}

const topBar = (right = '') => `
<header class="top"><div class="wrap">
  <a href="https://${ROOT}" aria-label="BoutiQ"><img src="https://${ROOT}/site/logo.png" alt="BoutiQ" width="94" height="30"></a>
  ${right}
</div></header>`;

const legalLinks = `<nav class="legal"><a href="https://${ROOT}/confidentialite">Confidentialité</a><a href="https://${ROOT}/conditions">Conditions</a><a href="https://${ROOT}/aide">Aide</a><a href="https://${ROOT}/suppression-compte">Supprimer un compte</a></nav>`;
const footer = `<footer><div class="wrap">Boutique en ligne créée avec <a href="https://${ROOT}">BoutiQ</a> · Créez la vôtre gratuitement${legalLinks}</div></footer>`;

function storePage(store, products, url) {
  const cur = currencyFor(store.country);
  const place = [store.city, store.country].filter(Boolean).join(', ');
  const about = store.tagline || store.description || 'Découvrez nos produits sur BoutiQ.';
  const deep = `boutiq://store/${encodeURIComponent(store.slug)}`;
  const phone = String(store.phone ?? '').replace(/\D/g, '');
  const wa = phone.length >= 8
    ? `https://wa.me/${phone}?text=${encodeURIComponent(`Bonjour ${store.name}, je viens de votre boutique BoutiQ : ${url}`)}`
    : null;
  const image = store.banner || store.logo || products[0]?.image || `https://${ROOT}/site/icon-512.png`;
  const initials = store.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  const grid = products.length
    ? `<div class="grid">${products
        .map(
          (p) => `
      <a class="prod" href="boutiq://product/${encodeURIComponent(p.id)}" data-app>
        <div class="ph"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">${
          p.oldPrice && p.oldPrice > p.price ? `<span class="off">-${Math.round((1 - p.price / p.oldPrice) * 100)}%</span>` : ''
        }</div>
        <div class="pn">${esc(p.name)}</div>
        <div class="pp">${price(p.price, cur)}${p.oldPrice && p.oldPrice > p.price ? ` <s>${price(p.oldPrice, cur)}</s>` : ''}</div>
      </a>`,
        )
        .join('')}</div>`
    : `<div class="empty">Les produits arrivent bientôt.</div>`;

  const body = `
${topBar(`<a class="pill" href="https://${ROOT}/store/${encodeURIComponent(store.slug)}">Voir la boutique</a>`)}
<main class="wrap">
  <section class="hero">
    <div class="cover">${store.banner ? `<img src="${esc(store.banner)}" alt="">` : ''}</div>
    <div class="id">
      <div class="logo">${store.logo ? `<img src="${esc(store.logo)}" alt="${esc(store.name)}">` : `<span>${esc(initials)}</span>`}</div>
      <h1 class="serif">${esc(store.name)}${store.verified ? ' <svg class="badge" viewBox="0 0 24 24" aria-label="Boutique vérifiée"><path fill="currentColor" d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3L2.6 15.8l1-3.1-1-3.1 2.6-1.9 1-3 3.2.1z"/><path fill="#fff" d="M10.6 15.6l-3.2-3.2 1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4z"/></svg>' : ''}</h1>
      ${place ? `<div class="place">${esc(place)}</div>` : ''}
      <p class="about">${esc(about)}</p>
      <div class="actions">
        <a class="pill" href="${deep}" data-app>Voir dans l'app BoutiQ</a>
        ${wa ? `<a class="pill wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      </div>
    </div>
  </section>
  ${store.promo ? `<div class="promo">${esc(store.promo)}</div>` : ''}
  <h2 class="serif sec">Nos produits <span>${products.length || ''}</span></h2>
  ${grid}
  <p class="hint" id="hint" hidden>Pas encore l'app BoutiQ ? Elle arrive très bientôt sur l'App Store et Google Play.</p>
</main>
${footer}
<style>
.hero{margin-top:16px;background:var(--card);border:1px solid var(--line);border-radius:24px;overflow:hidden}
.cover{height:clamp(140px,28vw,260px);background:linear-gradient(135deg,var(--accent),#2A1F18)}
.cover img{width:100%;height:100%;object-fit:cover}
.id{padding:0 20px 22px;text-align:center}
.logo{width:96px;height:96px;margin:-48px auto 12px;border-radius:50%;border:4px solid #fff;background:var(--accent);overflow:hidden;display:grid;place-items:center;box-shadow:0 6px 20px rgba(31,23,18,.15)}
.logo img{width:100%;height:100%;object-fit:cover}
.logo span{color:#fff;font-weight:700;font-size:30px}
h1{font-size:clamp(26px,5vw,36px);line-height:1.15;display:inline-flex;align-items:center;gap:8px}
.badge{width:24px;height:24px;color:var(--accent);flex:none}
.place{margin-top:6px;color:var(--muted);font-size:14px}
.about{margin:12px auto 0;max-width:560px;color:#4A3D33;line-height:1.5}
.actions{margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.promo{margin-top:14px;padding:12px 16px;border-radius:16px;background:var(--ink);color:#fff;text-align:center;font-weight:600}
.sec{margin:32px 0 14px;font-size:24px}
.sec span{font-family:'DM Sans',sans-serif;font-size:14px;color:var(--muted);font-weight:500}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
@media(min-width:640px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(min-width:900px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
.prod{display:block}
.ph{position:relative;aspect-ratio:4/5;border-radius:18px;overflow:hidden;background:#EFE6DA}
.ph img{width:100%;height:100%;object-fit:cover;transition:transform .3s}
.prod:hover .ph img{transform:scale(1.03)}
.off{position:absolute;top:10px;left:10px;background:#C0392B;color:#fff;font-size:12px;font-weight:700;padding:4px 8px;border-radius:999px}
.pn{margin-top:8px;font-size:14px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pp{margin-top:2px;font-weight:700}
.pp s{color:var(--muted);font-weight:400;font-size:13px}
.empty{padding:40px 16px;text-align:center;color:var(--muted);background:var(--card);border:1px dashed var(--line);border-radius:18px}
.hint{margin-top:18px;text-align:center;color:var(--muted);font-size:14px}
</style>
<script>
// Ouvre l'app si elle est installée ; sinon, petit message après un instant.
document.querySelectorAll('[data-app]').forEach(function(a){a.addEventListener('click',function(){
  setTimeout(function(){ if(!document.hidden){ var h=document.getElementById('hint'); h.hidden=false; h.scrollIntoView({behavior:'smooth',block:'center'}); } },1600);
});});
</script>`;

  return layout({
    title: `${store.name} · Boutique en ligne`,
    description: `${about}${place ? ` · ${place}` : ''}`,
    image,
    url,
    body,
    accent: store.accent,
  });
}

/** Pages légales (App Store, Google Play) : même texte que dans l'application. */
const LEGAL_PATHS = {
  confidentialite: 'confidentialite', privacy: 'confidentialite', 'privacy-policy': 'confidentialite',
  conditions: 'conditions', terms: 'conditions', cgu: 'conditions',
  'suppression-compte': 'suppression-compte', 'delete-account': 'suppression-compte', 'account-deletion': 'suppression-compte',
  aide: 'aide', support: 'aide', contact: 'aide',
};

function legalPage(id) {
  const doc = legal.docs[id];
  const { supportEmail, legalEntity, updated } = legal.config;
  const contact = supportEmail
    ? `Écrivez-nous à <a href="mailto:${esc(supportEmail)}">${esc(supportEmail)}</a>.`
    : 'Écrivez-nous depuis l’application : Paramètres → Aide.';
  const fill = (t) =>
    esc(t)
      .replace(/\{editeur\}/g, esc(legalEntity ?? 'l’équipe BoutiQ'))
      .replace(/\{contact\}/g, contact)
      .replace(/boutiq\.pro\/([a-z-]+)/g, (m, p) => `<a href="https://${ROOT}/${p}">${m}</a>`);
  const body = `
${topBar()}
<main class="wrap doc">
  <h1 class="serif">${esc(doc.title)}</h1>
  <p class="upd">Dernière mise à jour : ${esc(updated)}</p>
  <p class="lead">${fill(doc.intro)}</p>
  ${doc.sections
    .map((sec) => `<section><h2>${esc(sec.title)}</h2>${sec.paragraphs.map((p) => `<p>${fill(p)}</p>`).join('')}</section>`)
    .join('')}
</main>
${footer.replace(' · Créez la vôtre gratuitement', '')}
<style>
.doc{max-width:760px;padding-top:36px}
.doc h1{font-size:clamp(28px,5vw,40px);line-height:1.15}
.doc .upd{margin-top:8px;color:var(--muted);font-size:14px}
.doc .lead{margin-top:18px;font-size:17px;line-height:1.6;font-weight:500}
.doc section{margin-top:28px}
.doc h2{font-size:18px;margin-bottom:8px}
.doc p{line-height:1.65;color:#3B3029}
.doc section p+p{margin-top:8px}
.doc a{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
</style>`;
  return layout({
    title: `${doc.title} · BoutiQ`,
    description: doc.description,
    image: `https://${ROOT}/site/icon-512.png`,
    url: `https://${ROOT}/${id}`,
    body,
  });
}

function homePage() {
  const body = `
${topBar()}
<main class="wrap home">
  <img class="mark" src="https://${ROOT}/site/icon-512.png" alt="" width="96" height="96">
  <h1 class="serif">Votre boutique en ligne,<br>en quelques minutes.</h1>
  <p>Créez votre boutique sur l'app BoutiQ, ajoutez vos produits, et partagez votre propre adresse :</p>
  <div class="addr"><b>votreboutique</b>.boutiq.pro</div>
  <p class="soon">Bientôt sur l'App Store et Google Play.</p>
</main>
${footer.replace(' · Créez la vôtre gratuitement', '')}
<style>
.home{text-align:center;padding-top:56px}
.mark{margin:0 auto 20px;border-radius:24px;box-shadow:0 10px 30px rgba(31,23,18,.15)}
.home h1{font-size:clamp(30px,6vw,48px);line-height:1.1}
.home p{margin:16px auto 0;max-width:520px;color:var(--muted);line-height:1.5}
.addr{display:inline-block;margin-top:18px;padding:14px 22px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:18px}
.addr b{color:var(--accent)}
.soon{font-weight:600;color:var(--ink)!important}
</style>`;
  return layout({
    title: 'BoutiQ · Votre boutique en ligne',
    description: "Créez votre boutique en ligne en quelques minutes et partagez votre propre adresse.",
    image: `https://${ROOT}/site/icon-512.png`,
    url: `https://${ROOT}`,
    body,
  });
}

function notFoundPage(slug) {
  const body = `
${topBar()}
<main class="wrap" style="text-align:center;padding-top:72px">
  <h1 class="serif" style="font-size:32px">Boutique introuvable</h1>
  <p style="margin:14px auto 0;max-width:460px;color:var(--muted);line-height:1.5">L'adresse « ${esc(slug)} » ne correspond à aucune boutique. Vérifiez l'orthographe du lien.</p>
  <p style="margin-top:24px"><a class="pill" href="https://${ROOT}">Découvrir BoutiQ</a></p>
</main>
${footer}`;
  return layout({
    title: 'Boutique introuvable · BoutiQ',
    description: 'Cette boutique est introuvable.',
    image: `https://${ROOT}/site/icon-512.png`,
    url: `https://${ROOT}`,
    body,
    status: 404,
  });
}

export default async function handler(req, res) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || ROOT);
  const path = typeof req.query?.path === 'string' ? req.query.path : '';
  const h = host.split(':')[0].toLowerCase();
  const isBot = BOT.test(String(req.headers['user-agent'] || ''));
  const onSub = h.endsWith(`.${ROOT}`);
  const slug = requestedSlug(host, path);

  // www.boutiq.pro → boutiq.pro
  if (h.startsWith('www.')) {
    res.writeHead(308, { Location: `https://${ROOT}/${path}` });
    return res.end();
  }

  // Lien de boutique ouvert par une personne : direction la boutique dans l'app web.
  if (onSub && !isBot) {
    res.writeHead(302, { Location: slug ? `https://${ROOT}/store/${encodeURIComponent(slug)}` : `https://${ROOT}/`, 'Cache-Control': 'no-store' });
    return res.end();
  }

  const legalId = onSub ? undefined : LEGAL_PATHS[String(path).split('/').filter(Boolean)[0] ?? ''];

  let page;
  let cache = 'no-store';
  if (legalId) {
    page = legalPage(legalId);
    cache = 'public, s-maxage=300, stale-while-revalidate=86400';
  } else if (!slug) {
    page = homePage();
  } else {
    try {
      const r = await fetch(`${DATA}?slug=${encodeURIComponent(slug)}`);
      if (r.status === 404) page = notFoundPage(slug);
      else if (!r.ok) throw new Error(`data ${r.status}`);
      else {
        const { store, products } = await r.json();
        // Adresse officielle : le sous-domaine.
        page = storePage(store, products ?? [], `https://${store.slug}.${ROOT}`);
      }
    } catch {
      page = layout({
        title: 'BoutiQ',
        description: 'Boutique momentanément indisponible.',
        image: `https://${ROOT}/site/icon-512.png`,
        url: `https://${ROOT}`,
        body: `${topBar()}<main class="wrap" style="text-align:center;padding-top:72px"><h1 class="serif">Un instant…</h1><p style="margin-top:12px;color:var(--muted)">La boutique est momentanément indisponible. Réessayez dans quelques secondes.</p></main>`,
        status: 503,
      });
    }
  }

  res.statusCode = page.status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(page.html);
}
