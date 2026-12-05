import { feedProducts } from '@/api/catalog';
import { isStoreBlocked } from '@/api/safety';
import type { Product } from '@/types';

/**
 * Recommandations de la fiche produit, sans sous-catégories en base : on reconnaît des
 * « familles » de produits par les mots du nom et de la description, puis on classe :
 *   1. même famille (perruque → mèches, tissages, perruques…) ;
 *   2. caractéristiques communes (mots en commun : « wax », « Bluetooth », « cuir »…) ;
 *   3. familles complémentaires (robe en wax → sacs et bijoux ; écouteurs → batterie) ;
 *   4. reste de la même catégorie ; un prix proche départage.
 */

type Family = 'hair' | 'skin' | 'audio' | 'tech' | 'clothing' | 'accessory' | 'food' | 'furniture' | 'decor';

const FAMILIES: Record<Family, string[]> = {
  hair: ['perruque', 'meche', 'tissage', 'tresse', 'cheveu', 'wig', 'lace', 'frontal', 'closure', 'natte', 'extension'],
  skin: ['karite', 'serum', 'lait', 'creme', 'savon', 'lotion', 'peau', 'visage', 'corps', 'gommage', 'beurre'],
  audio: ['ecouteur', 'casque', 'enceinte', 'audio', 'son', 'bluetooth', 'micro'],
  tech: ['batterie', 'chargeur', 'cable', 'montre', 'telephone', 'smartphone', 'tablette', 'ordinateur', 'usb'],
  clothing: ['robe', 'ensemble', 'top', 'pagne', 'wax', 'chemise', 'jupe', 'pantalon', 'boubou', 'veste', 'tenue', 'crop'],
  // « boucle » seul est ambigu (« bouclée » pour des cheveux) : les créoles suffisent pour les bijoux d'oreilles.
  accessory: ['sac', 'cabas', 'creole', 'collier', 'bracelet', 'lunette', 'bijou', 'montre', 'ceinture', 'foulard'],
  food: ['riz', 'huile', 'epice', 'ananas', 'mangue', 'fruit', 'legume', 'farine', 'piment', 'sauce'],
  furniture: ['lampe', 'fauteuil', 'canape', 'table', 'chaise', 'lit', 'meuble', 'etagere'],
  decor: ['coussin', 'tapis', 'rideau', 'vase', 'cadre', 'bougie', 'decoration'],
};

const COMPLEMENTS: Partial<Record<Family, Family[]>> = {
  hair: ['skin'],
  skin: ['hair'],
  audio: ['tech'],
  tech: ['audio'],
  clothing: ['accessory'],
  accessory: ['clothing'],
  furniture: ['decor'],
  decor: ['furniture'],
};

const STOP = new Set(['avec', 'pour', 'dans', 'votre', 'vos', 'sans', 'tres', 'plus', 'tout', 'toute', 'tous', 'leger', 'legere', 'piece', 'lot', 'porte', 'jour', 'aspect', 'boucle', 'grand', 'grande', 'petit', 'idea', 'ideal', 'ideale', 'qualite', 'couleur', 'livraison', 'les', 'des', 'une', 'aux', 'est', 'qui', 'que', 'sur', 'par']);

const words = (p: Product) =>
  new Set(
    `${p.name} ${p.description}`
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map((w) => (w.length > 4 ? w.replace(/(es|s|x)$/, '') : w)),
  );

const familiesOf = (ws: Set<string>) =>
  (Object.keys(FAMILIES) as Family[]).filter((f) => FAMILIES[f].some((k) => [...ws].some((w) => w.startsWith(k) || (w.length >= 4 && k.startsWith(w)))));

function score(base: Product, baseWords: Set<string>, baseFamilies: Family[], p: Product): number {
  const ws = words(p);
  const fams = familiesOf(ws);
  let s = 0;
  if (fams.some((f) => baseFamilies.includes(f))) s += 100;
  const shared = [...ws].filter((w) => w.length >= 4 && baseWords.has(w)).length;
  s += Math.min(shared, 3) * 25;
  if (fams.some((f) => baseFamilies.some((b) => COMPLEMENTS[b]?.includes(f)))) s += 40;
  if (p.categoryId === base.categoryId) s += 20;
  const ratio = Math.min(p.price, base.price) / Math.max(p.price, base.price, 1);
  s += Math.round(ratio * 10);
  return s;
}

/**
 * Recommandations pour une fiche : « Dans la même boutique » et « Vous aimerez aussi »,
 * sans répéter les mêmes articles dans les deux sections quand le catalogue le permet.
 */
export function recommendationsFor(product: Product, sizes = { store: 6, similar: 8 }) {
  const baseWords = words(product);
  const baseFamilies = familiesOf(baseWords);
  const pool = feedProducts({ sort: 'relevance' }).filter((p) => p.id !== product.id && !isStoreBlocked(p.storeId));
  const ranked = pool
    .map((p) => ({ p, s: score(product, baseWords, baseFamilies, p) }))
    // Au moins une vraie parenté (famille, complément, catégorie ou deux mots en commun).
    .filter((x) => x.s >= 30)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p);

  const sameStore = ranked.filter((p) => p.storeId === product.storeId).slice(0, sizes.store);
  const shown = new Set(sameStore.map((p) => p.id));
  const similar = ranked.filter((p) => p.storeId !== product.storeId && !shown.has(p.id));
  return { sameStore, similar: similar.slice(0, sizes.similar) };
}
