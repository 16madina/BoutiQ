import { COLOR_PRESETS, SIZE_PRESETS } from '@/utils/productForm';

/**
 * Variantes « intelligentes » : le vendeur saisit des variantes comme « Rouge · M » ou « 500 ml »
 * (voir l'éditeur de produit). On en tire des dimensions (Couleur, Taille, Contenance…) pour
 * proposer un choix par dimension, avec pastilles pour les couleurs et options indisponibles grisées.
 * Rien n'est inventé : seules les combinaisons saisies par le vendeur existent.
 */

export const VARIANT_SEPARATOR = ' · ';

/** Variante telle que vue par le client (catalogue public). */
export type ProductVariant = { label: string; price: number; stock: number };

export type DimensionKind = 'color' | 'size' | 'length' | 'volume' | 'weight' | 'capacity' | 'option';

export interface VariantDimension {
  kind: DimensionKind;
  /** Nom affiché (« Couleur », « Longueur »…). */
  name: string;
  /** Valeurs dans l'ordre de saisie. */
  values: string[];
}

const LABELS: Record<DimensionKind, string> = {
  color: 'Couleur',
  size: 'Taille',
  length: 'Longueur',
  volume: 'Contenance',
  weight: 'Poids',
  capacity: 'Capacité',
  option: 'Option',
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const COLOR_NAMES = new Set(COLOR_PRESETS.map((c) => norm(c.name)));
const SIZE_NAMES = new Set(SIZE_PRESETS.flatMap((p) => p.values.map(norm)));

/** Nature d'une valeur : couleur connue, taille, longueur (pouces, cm), contenance (ml), poids (g, kg), capacité (Go, mAh). */
function kindOf(value: string, colors: Set<string>, sizes: Set<string>): DimensionKind {
  const v = norm(value);
  if (colors.has(v) || COLOR_NAMES.has(v)) return 'color';
  if (sizes.has(v) || SIZE_NAMES.has(v)) return 'size';
  if (/\d\s*("|''|pouces?|inch|cm)\b/.test(v) || /\d\s*"$/.test(v)) return 'length';
  if (/\d\s*(ml|cl|l|litres?)\b/.test(v)) return 'volume';
  if (/\d\s*(mg|g|kg|grammes?|kilos?)\b/.test(v)) return 'weight';
  if (/\d\s*(go|gb|to|tb|mah|w)\b/.test(v)) return 'capacity';
  return 'option';
}

/** Dimension d'une liste de valeurs : la nature commune à la majorité des valeurs. */
function dimensionFor(values: string[], colors: Set<string>, sizes: Set<string>): VariantDimension {
  const tally = new Map<DimensionKind, number>();
  for (const v of values) {
    const k = kindOf(v, colors, sizes);
    tally.set(k, (tally.get(k) ?? 0) + 1);
  }
  const [kind] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['option'];
  return { kind, name: LABELS[kind], values };
}

/**
 * Dimensions des variantes. Toutes les étiquettes doivent avoir le même nombre de parties
 * (« Rouge · M », « Noir · L ») ; sinon une seule dimension « Option » avec les étiquettes entières.
 */
export function variantDimensions(variants: ProductVariant[], productColors: string[] = [], productSizes: string[] = []): VariantDimension[] {
  if (!variants.length) return [];
  const colors = new Set(productColors.map(norm));
  const sizes = new Set(productSizes.map(norm));
  const parts = variants.map((v) => v.label.split(VARIANT_SEPARATOR).map((p) => p.trim()));
  const n = parts[0].length;
  const regular = n > 1 && parts.every((p) => p.length === n && p.every(Boolean));
  if (!regular) return [dimensionFor(variants.map((v) => v.label), colors, sizes)];
  return Array.from({ length: n }, (_, i) => dimensionFor([...new Set(parts.map((p) => p[i]))], colors, sizes));
}

/** Parties d'une variante selon les dimensions. */
export function variantParts(v: ProductVariant, dims: VariantDimension[]): string[] {
  if (dims.length <= 1) return [v.label];
  return v.label.split(VARIANT_SEPARATOR).map((p) => p.trim());
}

/** Variante correspondant à un choix complet (une valeur par dimension), sinon undefined. */
export function findVariant(variants: ProductVariant[], dims: VariantDimension[], picked: (string | undefined)[]): ProductVariant | undefined {
  if (picked.some((p) => !p) || picked.length !== dims.length) return undefined;
  return variants.find((v) => variantParts(v, dims).every((p, i) => p === picked[i]));
}

/**
 * Une valeur est-elle encore possible, compte tenu des autres choix ? Elle l'est s'il existe
 * une variante en stock qui la contient et respecte les choix déjà faits sur les autres dimensions.
 */
export function isAvailable(variants: ProductVariant[], dims: VariantDimension[], picked: (string | undefined)[], dim: number, value: string): boolean {
  return variants.some((v) => {
    if (v.stock <= 0) return false;
    const parts = variantParts(v, dims);
    if (parts[dim] !== value) return false;
    return parts.every((p, i) => i === dim || !picked[i] || picked[i] === p);
  });
}

/** Fourchette de prix des variantes encore possibles (pour « À partir de … »). */
export function priceRange(variants: ProductVariant[]): [number, number] | undefined {
  const prices = variants.map((v) => v.price);
  if (!prices.length) return undefined;
  return [Math.min(...prices), Math.max(...prices)];
}
