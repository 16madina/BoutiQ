import { feedProducts, getStore } from '@/api/catalog';
import type { CategoryId, Product, Store } from '@/types';
import { discountPercent } from '@/utils/format';

/**
 * Données réelles des univers : produits visibles (boutiques autorisées à vendre, sans les
 * boutiques bloquées par la personne), boutiques qui y vendent, promotions. Rien d'inventé.
 */

export function categoryProducts(id: CategoryId): Product[] {
  return feedProducts({ categoryId: id, sort: 'relevance' });
}

/** Boutiques actives qui vendent dans cet univers, celles qui y ont le plus d'articles d'abord. */
export function storesIn(products: Product[]): Store[] {
  const tally = new Map<string, number>();
  for (const p of products) tally.set(p.storeId, (tally.get(p.storeId) ?? 0) + 1);
  return [...tally.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => getStore(id))
    .filter((s): s is Store => !!s && s.salesEnabled !== false);
}

export const isPromo = (p: Product) => !!discountPercent(p.price, p.oldPrice);

/** Nombre d'articles par univers et chiffres de la page Explorer. */
export function exploreStats() {
  const all = feedProducts({ sort: 'relevance' });
  const counts: Record<string, number> = {};
  for (const p of all) counts[p.categoryId] = (counts[p.categoryId] ?? 0) + 1;
  return { counts, stores: storesIn(all).length, promos: all.filter(isPromo).length };
}
