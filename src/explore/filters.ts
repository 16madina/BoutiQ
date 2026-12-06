import { getStore } from '@/api/catalog';
import type { Product, Subcategory } from '@/types';
import { discountPercent, formatFCFA } from '@/utils/format';

/**
 * Filtres et tri d'un univers, calculés sur les vrais produits. Une option n'est proposée
 * que si les données la rendent utile (pas de filtre « Évaluations » tant qu'il n'y a pas d'avis).
 */

export type ExploreSort = 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'discount' | 'rating';

export interface ExploreFilters {
  subcategory?: string;
  priceMin?: number;
  priceMax?: number;
  stores: string[];
  cities: string[];
  sizes: string[];
  colors: string[];
  inStock: boolean;
  promo: boolean;
  minRating?: number;
  sort: ExploreSort;
}

export const EMPTY_FILTERS: ExploreFilters = { stores: [], cities: [], sizes: [], colors: [], inStock: false, promo: false, sort: 'relevance' };

export const SORT_LABELS: Record<ExploreSort, string> = {
  relevance: 'Pertinence',
  newest: 'Nouveautés',
  price_asc: 'Prix croissant',
  price_desc: 'Prix décroissant',
  discount: 'Meilleures réductions',
  rating: 'Meilleures évaluations',
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const inStock = (p: Product) => (p.variants?.length ? p.variants.some((v) => v.stock > 0) : (p.stock ?? 1) > 0);
const cityOf = (p: Product) => getStore(p.storeId)?.city?.trim() || undefined;

/** Ce que les produits de l'univers permettent de filtrer. */
export function filterOptions(products: Product[], subcategories: Subcategory[] = []) {
  const stores = new Map<string, string>();
  const cities = new Set<string>();
  const sizes = new Set<string>();
  const colors = new Set<string>();
  let min = Infinity;
  let max = 0;
  for (const p of products) {
    const s = getStore(p.storeId);
    if (s) stores.set(s.id, s.name);
    const c = cityOf(p);
    if (c) cities.add(c);
    p.sizes?.forEach((x) => sizes.add(x));
    p.colors?.forEach((x) => colors.add(x));
    min = Math.min(min, p.price);
    max = Math.max(max, p.price);
  }
  // Seulement les sous-catégories qui ont au moins un article, avec leur nombre réel.
  const subs = subcategories
    .map((s) => ({ id: s.id, name: s.name, count: products.filter((p) => p.subcategoryId === s.id).length }))
    .filter((s) => s.count > 0);
  return {
    subcategories: subs,
    stores: [...stores.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    cities: [...cities].sort(),
    sizes: [...sizes],
    colors: [...colors],
    hasPromos: products.some((p) => !!discountPercent(p.price, p.oldPrice)),
    hasRatings: products.some((p) => p.reviewsCount > 0),
    hasStockOut: products.some((p) => !inStock(p)),
    price: products.length ? { min, max } : undefined,
  };
}

export type FilterOptions = ReturnType<typeof filterOptions>;

export function sortsFor(o: FilterOptions): ExploreSort[] {
  return ['relevance', 'newest', 'price_asc', 'price_desc', ...(o.hasPromos ? (['discount'] as const) : []), ...(o.hasRatings ? (['rating'] as const) : [])];
}

export function applyFilters(products: Product[], f: ExploreFilters, query = ''): Product[] {
  const words = norm(query.trim()).split(/\s+/).filter(Boolean);
  const out = products.filter((p) => {
    if (f.subcategory && p.subcategoryId !== f.subcategory) return false;
    if (f.priceMin != null && p.price < f.priceMin) return false;
    if (f.priceMax != null && p.price > f.priceMax) return false;
    if (f.stores.length && !f.stores.includes(p.storeId)) return false;
    if (f.cities.length && !f.cities.includes(cityOf(p) ?? '')) return false;
    if (f.sizes.length && !p.sizes?.some((s) => f.sizes.includes(s))) return false;
    if (f.colors.length && !p.colors?.some((c) => f.colors.includes(c))) return false;
    if (f.inStock && !inStock(p)) return false;
    if (f.promo && !discountPercent(p.price, p.oldPrice)) return false;
    if (f.minRating != null && (p.reviewsCount === 0 || p.rating < f.minRating)) return false;
    if (words.length) {
      const hay = norm(`${p.name} ${p.description} ${getStore(p.storeId)?.name ?? ''} ${p.collection ?? ''}`);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  const pct = (p: Product) => discountPercent(p.price, p.oldPrice) ?? 0;
  switch (f.sort) {
    case 'newest':
      return out.sort((a, b) => a.createdRank - b.createdRank);
    case 'price_asc':
      return out.sort((a, b) => a.price - b.price);
    case 'price_desc':
      return out.sort((a, b) => b.price - a.price);
    case 'discount':
      return out.sort((a, b) => pct(b) - pct(a));
    case 'rating':
      return out.sort((a, b) => b.rating * Math.min(b.reviewsCount, 20) - a.rating * Math.min(a.reviewsCount, 20));
    default:
      // Pertinence : disponibles d'abord, puis les réductions, puis les plus récents.
      return out.sort((a, b) => Number(inStock(b)) - Number(inStock(a)) || Number(pct(b) > 0) - Number(pct(a) > 0) || a.createdRank - b.createdRank);
  }
}

/** Pastilles des filtres actifs (chacune sait se retirer). */
export function activePills(f: ExploreFilters, o: FilterOptions): { key: string; label: string; remove: (f: ExploreFilters) => ExploreFilters }[] {
  const pills: { key: string; label: string; remove: (f: ExploreFilters) => ExploreFilters }[] = [];
  if (f.subcategory) pills.push({ key: 'sub', label: o.subcategories.find((s) => s.id === f.subcategory)?.name ?? 'Sous-catégorie', remove: (x) => ({ ...x, subcategory: undefined }) });
  if (f.priceMin != null || f.priceMax != null) {
    const label = f.priceMin != null && f.priceMax != null ? `${formatFCFA(f.priceMin)} – ${formatFCFA(f.priceMax)}` : f.priceMin != null ? `Dès ${formatFCFA(f.priceMin)}` : `Jusqu’à ${formatFCFA(f.priceMax!)}`;
    pills.push({ key: 'price', label, remove: (x) => ({ ...x, priceMin: undefined, priceMax: undefined }) });
  }
  f.stores.forEach((id) => pills.push({ key: `s-${id}`, label: o.stores.find((s) => s.id === id)?.name ?? 'Boutique', remove: (x) => ({ ...x, stores: x.stores.filter((s) => s !== id) }) }));
  f.cities.forEach((c) => pills.push({ key: `c-${c}`, label: c, remove: (x) => ({ ...x, cities: x.cities.filter((s) => s !== c) }) }));
  f.sizes.forEach((c) => pills.push({ key: `t-${c}`, label: `Taille ${c}`, remove: (x) => ({ ...x, sizes: x.sizes.filter((s) => s !== c) }) }));
  f.colors.forEach((c) => pills.push({ key: `k-${c}`, label: c, remove: (x) => ({ ...x, colors: x.colors.filter((s) => s !== c) }) }));
  if (f.inStock) pills.push({ key: 'stock', label: 'Disponibles', remove: (x) => ({ ...x, inStock: false }) });
  if (f.promo) pills.push({ key: 'promo', label: 'En réduction', remove: (x) => ({ ...x, promo: false }) });
  if (f.minRating != null) pills.push({ key: 'rating', label: `${f.minRating} ★ et plus`, remove: (x) => ({ ...x, minRating: undefined }) });
  return pills;
}

export const filterCount = (f: ExploreFilters) =>
  Number(!!f.subcategory) + (f.priceMin != null || f.priceMax != null ? 1 : 0) + f.stores.length + f.cities.length + f.sizes.length + f.colors.length + Number(f.inStock) + Number(f.promo) + Number(f.minRating != null);
