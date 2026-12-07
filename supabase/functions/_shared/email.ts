// Modèle commun des e-mails BoutiQ (vérification de l'adresse, mot de passe oublié).
// Charte de l'application : fond ivoire, en-tête champagne (le logo brun et doré y est bien lisible),
// titre en serif, bouton caramel foncé (texte blanc lisible). Tableaux et styles en ligne : compatible
// Gmail, Outlook et Apple Mail. Le mode sombre des messageries est désactivé (couleurs fixes).

export const SITE = 'https://boutiq.pro';

export const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const C = {
  page: '#FAF6F0',
  card: '#FFFFFF',
  header: '#F5EDE3',
  gold: '#C9962E',
  ink: '#2A1B12',
  text: '#4A3B31',
  muted: '#8A7D73',
  button: '#8A542C',
  line: '#EFE5D8',
};

const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

export function emailLayout(o: {
  /** Texte d'aperçu affiché par la messagerie à côté de l'objet. */
  preheader: string;
  name?: string;
  title: string;
  body: string;
  cta: string;
  link: string;
  note: string;
}) {
  const hello = o.name ? `Bonjour ${escape(o.name)},` : 'Bonjour,';
  const link = escape(o.link);
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${escape(o.title)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}">
<tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:${C.card};border-radius:24px;overflow:hidden;border:1px solid ${C.line}">
    <tr><td align="center" style="background:${C.header};padding:30px 24px 26px">
      <a href="${SITE}" style="text-decoration:none"><img src="${SITE}/site/logo.png" width="190" height="61" alt="BoutiQ" style="display:block;width:190px;height:auto;border:0;outline:none"></a>
    </td></tr>
    <tr><td style="height:3px;line-height:3px;font-size:0;background:${C.gold}">&nbsp;</td></tr>
    <tr><td style="padding:32px 26px 8px;font-family:${SANS}">
      <h1 style="margin:0 0 18px;font-family:${SERIF};font-size:26px;line-height:1.25;font-weight:700;color:${C.ink}">${escape(o.title)}</h1>
      <p style="margin:0 0 12px;font-size:16px;line-height:1.55;color:${C.ink}">${hello}</p>
      <p style="margin:0 0 28px;font-size:16px;line-height:1.55;color:${C.text}">${o.body}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
        <td align="center" style="border-radius:999px;background:${C.button}">
          <a href="${link}" style="display:inline-block;padding:15px 24px;font-family:${SANS};font-size:15.5px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px">${escape(o.cta)}</a>
        </td>
      </tr></table>
      <p style="margin:28px 0 0;font-size:13.5px;line-height:1.55;color:${C.muted}">${escape(o.note)}</p>
    </td></tr>
    <tr><td style="padding:22px 26px 28px;font-family:${SANS}">
      <p style="margin:0 0 6px;font-size:12.5px;line-height:1.5;color:${C.muted}">Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :</p>
      <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all"><a href="${link}" style="color:${C.button}">${link}</a></p>
    </td></tr>
  </table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">
    <tr><td align="center" style="padding:22px 20px 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${C.muted}">
      <span style="font-family:${SERIF};font-size:14px;color:${C.ink}">BoutiQ</span> · Votre boutique. Votre univers.<br>
      <a href="${SITE}" style="color:${C.muted};text-decoration:underline">boutiq.pro</a> · E-mail automatique, merci de ne pas y répondre.
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
