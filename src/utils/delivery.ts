import { COUNTRIES } from "@/data/countries";
import { DELIVERY_CITIES } from "@/data/deliveryCities";
import type { DeliveryZone } from "@/types/seller";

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
 * Livraison estimée pour une commande d'une boutique (une seule livraison par boutique) :
 * le prix le plus élevé parmi ses produits pour la ville du client.
 * - undefined : aucun produit n'a de zones (livraison à convenir, comme avant) ;
 * - { price: null } : au moins un produit ne livre pas encore à cette ville ;
 * - { price, label } : prix estimé.
 */
export function estimateDelivery(
  zonesPerProduct: (DeliveryZone[] | undefined)[],
  city: string,
  storeCountry?: string,
): { price: number | null; label?: string } | undefined {
  const withZones = zonesPerProduct.filter(
    (z): z is DeliveryZone[] => !!z?.length,
  );
  if (!withZones.length || !city.trim()) return undefined;
  let best: DeliveryZone | undefined;
  for (const zones of withZones) {
    const z = zoneFor(zones, city) ?? zoneFor(zones, city, storeCountry);
    if (!z) return { price: null };
    if (!best || z.price > best.price) best = z;
  }
  return best
    ? { price: best.price, label: best.city ?? countryOf(best.country)?.name }
    : undefined;
}
