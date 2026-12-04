import { COUNTRIES } from "@/data/countries";
import { DELIVERY_CITIES } from "@/data/deliveryCities";
import { formatFCFA } from "@/utils/format";
import type { DeliveryDelay, DeliveryZone } from "@/types/seller";

/** Délais proposés au vendeur (jours ouvrés comptés comme des jours, pour rester simple). */
export const DELAYS: { key: DeliveryDelay; label: string; min: number; max: number }[] = [
  { key: "same_day", label: "Le jour même", min: 0, max: 0 },
  { key: "1d", label: "24 h", min: 1, max: 1 },
  { key: "2d", label: "2 jours", min: 2, max: 2 },
  { key: "3d", label: "3 jours", min: 3, max: 3 },
  { key: "5d", label: "5 jours", min: 4, max: 5 },
  { key: "1w", label: "1 semaine", min: 5, max: 7 },
  { key: "2w", label: "2 semaines", min: 10, max: 14 },
];

export function delayOf(key?: string) {
  return DELAYS.find((d) => d.key === key);
}

const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
function dayLabel(d: Date) {
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/**
 * Date de livraison estimée, façon grandes boutiques en ligne :
 * « Livré aujourd’hui », « Livré demain, mer. 3 déc. », « Livré d’ici le ven. 6 déc. »,
 * « Livré entre le lun. 9 et le mer. 11 déc. ».
 */
export function etaText(key?: string, now = new Date()) {
  const d = delayOf(key);
  if (!d) return undefined;
  const at = (n: number) => {
    const x = new Date(now);
    x.setDate(x.getDate() + n);
    return x;
  };
  if (d.max === 0) return "Livré aujourd’hui";
  if (d.max === 1) return `Livré demain, ${dayLabel(at(1))}`;
  if (d.min === d.max) return `Livré d’ici le ${dayLabel(at(d.max))}`;
  return `Livré entre le ${dayLabel(at(d.min))} et le ${dayLabel(at(d.max))}`;
}

/** Comparaison sans accents ni majuscules. */
export function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "'")
    .trim()
    .toLowerCase();
}

export function countryOf(code: string) {
  return COUNTRIES.find((c) => c.code === code);
}

/** Code pays depuis un nom (« Côte d'Ivoire » → CI) ou un code. */
export function countryCode(nameOrCode?: string) {
  if (!nameOrCode) return undefined;
  const n = norm(nameOrCode);
  return COUNTRIES.find((c) => c.code.toLowerCase() === n || norm(c.name) === n)
    ?.code;
}

/** « 🇨🇮 Abidjan » ou « 🇨🇮 Tout le pays (Côte d'Ivoire) ». */
export function zoneLabel(z: DeliveryZone, withCountry = true) {
  const c = countryOf(z.country);
  const flag = c?.flag ?? "🌍";
  if (z.city)
    return withCountry
      ? `${flag} ${z.city}, ${c?.name ?? z.country}`
      : `${flag} ${z.city}`;
  return `${flag} ${withCountry ? `Tout le pays · ${c?.name ?? z.country}` : "Tout le pays"}`;
}

/** Villes proposées pour un pays, filtrées par ce que le vendeur tape (début des mots d'abord). */
export function citySuggestions(
  country: string,
  typed: string,
  exclude: string[] = [],
  max = 8,
) {
  const list = DELIVERY_CITIES[country] ?? [];
  const t = norm(typed);
  const skip = new Set(exclude.map(norm));
  const pool = list.filter((c) => !skip.has(norm(c)));
  if (!t) return pool.slice(0, max);
  const starts = pool.filter(
    (c) =>
      norm(c).startsWith(t) ||
      norm(c)
        .split(/[\s-]/)
        .some((w) => w.startsWith(t)),
  );
  const contains = pool.filter(
    (c) => !starts.includes(c) && norm(c).includes(t),
  );
  return [...starts, ...contains].slice(0, max);
}

/** Nettoie les zones avant l'envoi : pays connus, villes propres, prix entiers positifs, sans doublon. */
export function cleanZones(zones?: DeliveryZone[]): DeliveryZone[] {
  const seen = new Set<string>();
  const out: DeliveryZone[] = [];
  for (const z of zones ?? []) {
    if (!z || !countryOf(z.country)) continue;
    const city = z.city?.trim().replace(/\s+/g, " ").slice(0, 60) || undefined;
    const key = `${z.country}|${city ? norm(city) : "*"}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      country: z.country,
      ...(city ? { city } : {}),
      price: Math.max(
        0,
        Math.min(Math.round(Number(z.price) || 0), 10_000_000),
      ),
      ...(delayOf(z.delay) ? { delay: z.delay } : {}),
    });
    if (out.length >= 30) break;
  }
  return out;
}

/** Lit les zones renvoyées par la base (tolère un contenu inattendu). */
export function readZones(raw: unknown): DeliveryZone[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const zones = cleanZones(raw as DeliveryZone[]);
  return zones.length ? zones : undefined;
}

/** Trie : par pays (ordre de saisie), « tout le pays » après les villes, puis par ville. */
export function sortZones(zones: DeliveryZone[]) {
  const order = [...new Set(zones.map((z) => z.country))];
  return [...zones].sort(
    (a, b) =>
      order.indexOf(a.country) - order.indexOf(b.country) ||
      (a.city ? 0 : 1) - (b.city ? 0 : 1) ||
      (a.city ?? "").localeCompare(b.city ?? "", "fr"),
  );
}

/**
 * Zone qui s'applique à une adresse : la ville exacte d'abord, sinon « tout le pays ».
 * Sans pays connu, on cherche la ville dans toutes les zones.
 */
export function zoneFor(
  zones: DeliveryZone[] | undefined,
  city?: string,
  country?: string,
): DeliveryZone | undefined {
  if (!zones?.length) return undefined;
  const code = countryCode(country);
  const c = city ? norm(city) : "";
  const inCountry = code ? zones.filter((z) => z.country === code) : zones;
  if (c) {
    const exact = inCountry.find((z) => z.city && norm(z.city) === c);
    if (exact) return exact;
  }
  if (code) return inCountry.find((z) => !z.city);
  // Pays inconnu : une ville connue d'un pays de livraison → la zone « tout le pays » de ce pays.
  if (c) {
    const home = Object.entries(DELIVERY_CITIES).find(
      ([cc, list]) =>
        zones.some((z) => z.country === cc) && list.some((x) => norm(x) === c),
    )?.[0];
    if (home) return zones.find((z) => z.country === home && !z.city);
  }
  return undefined;
}

/** Prix le plus bas (pour « Livraison dès … »). */
export function cheapestZone(zones?: DeliveryZone[]) {
  if (!zones?.length) return undefined;
  return zones.reduce((a, b) => (b.price < a.price ? b : a));
}

/**
 * Pays de livraison d'une adresse : celui de la ville s'il est connu (Dakar → SN),
 * sinon le pays de la boutique. Le serveur fait le même calcul avec ce pays (place_order).
 */
export function deliveryCountry(city: string, storeCountry?: string): string | undefined {
  const c = norm(city);
  if (c) {
    const found = Object.entries(DELIVERY_CITIES).find(([, list]) => list.some((x) => norm(x) === c))?.[0];
    if (found) return found;
  }
  return countryCode(storeCountry);
}

/**
 * Livraison d'une commande d'une boutique (une seule livraison par boutique), même règle que le
 * serveur : pour chaque produit, la ville exacte du pays de livraison, sinon « tout le pays » ;
 * prix = le plus élevé, délai = le plus long.
 * - undefined : aucun produit n'a de zones (livraison à convenir) ;
 * - { price: null } : au moins un produit ne livre pas à cette adresse (à convenir) ;
 * - { price, label, delay } : livraison ajoutée au total.
 */
export function estimateDelivery(
  zonesPerProduct: (DeliveryZone[] | undefined)[],
  city: string,
  storeCountry?: string,
): { price: number | null; label?: string; delay?: DeliveryDelay } | undefined {
  const withZones = zonesPerProduct.filter((z): z is DeliveryZone[] => !!z?.length);
  if (!withZones.length || !city.trim()) return undefined;
  const country = deliveryCountry(city, storeCountry);
  if (!country) return { price: null };
  let best: DeliveryZone | undefined;
  let delay: DeliveryDelay | undefined;
  for (const zones of withZones) {
    const z = zoneFor(zones, city, country);
    if (!z) return { price: null };
    if (!best || z.price > best.price) best = z;
    if (z.delay && (!delay || (delayOf(z.delay)?.max ?? 0) > (delayOf(delay)?.max ?? 0))) delay = z.delay;
  }
  return best ? { price: best.price, label: best.city ?? countryOf(best.country)?.name, delay } : undefined;
}

/**
 * Résumé court de la livraison d'une boutique (bande « Livraison » de la vitrine), d'après les zones
 * de ses produits : « À Abidjan dès 1 500 FCFA ». Sans zone : à convenir avec le vendeur.
 */
export function storeDeliverySummary(zonesByProduct: (DeliveryZone[] | undefined)[]): string {
  const best = cheapestZone(zonesByProduct.flatMap((z) => z ?? []));
  if (!best) return "À convenir avec le vendeur";
  const price = best.price === 0 ? "offerte" : `dès ${formatFCFA(best.price)}`;
  return best.city ? `À ${best.city} ${price}` : best.price === 0 ? "Livraison offerte" : `Dès ${formatFCFA(best.price)}`;
}
