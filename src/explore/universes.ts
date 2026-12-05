import { create } from 'zustand';

import { CATEGORIES } from '@/data/demo';
import { supabase } from '@/lib/supabase';
import { isDark } from '@/theme';
import type { Category, CategoryId } from '@/types';

/**
 * Univers de la page Explorer : couleur, illustrations 3D, accroche et place dans la grille Bento.
 *
 * Valeurs par défaut ci-dessous. L'équipe peut les changer sans nouvelle version de l'app en
 * écrivant la ligne « categories » de la table app_config (lecture par tous, écriture réservée
 * à la modération) — voir docs/categories-config.md.
 */

const FLUENT = 'https://cdn.jsdelivr.net/gh/microsoft/fluentui-emoji@main/assets';
/** Illustration 3D (collection Fluent 3D, licence MIT, mise en cache par l'app). */
export const art3d = (name: string) => `${FLUENT}/${encodeURIComponent(name)}/3D/${name.toLowerCase().replace(/ /g, '_')}_3d.png`;

/** Taille d'une carte dans la grille : haute, toute la largeur, carrée. */
export type BentoSize = 'tall' | 'wide' | 'square';

export interface Universe {
  id: CategoryId;
  name: string;
  /** Accroche courte (cartes larges et bannière). */
  tagline: string;
  /** Couleur de fond propre à l'univers (pastel), adaptée au mode sombre. */
  color: string;
  /** Teinte foncée de la même famille, pour les textes et icônes posés sur la couleur. */
  ink: string;
  /** Illustrations 3D : objet principal, puis objets secondaires (cartes et bannière). */
  art: string[];
  size?: BentoSize;
  featured: boolean;
  /** Masqué de la page Explorer. */
  hidden: boolean;
  /** Visible mais temporairement fermé (page interne avec un message). */
  unavailable: boolean;
}

interface Defaults {
  tagline: string;
  light: string;
  dark: string;
  ink: string;
  inkDark: string;
  art: string[];
}

/** Couleurs de base des univers (charte BoutiQ, phase 3). */
const DEFAULTS: Record<CategoryId, Defaults> = {
  mode: { tagline: 'Pagnes, robes, sacs et créateurs', light: '#EAD2BC', dark: '#3F2C1F', ink: '#5E3A22', inkDark: '#F1DCC8', art: ['Handbag', 'Dress', 'High-heeled shoe'] },
  electronique: { tagline: 'Téléphones, audio et accessoires', light: '#D8E3F1', dark: '#1F2A39', ink: '#233B5C', inkDark: '#D8E3F1', art: ['Mobile phone', 'Headphone', 'Laptop'] },
  beaute: { tagline: 'Soins, cheveux et parfums', light: '#EED4E0', dark: '#3B2431', ink: '#6A2E4A', inkDark: '#F2D9E5', art: ['Lipstick', 'Lotion bottle', 'Bottle with popping cork'] },
  maison: { tagline: 'Mobilier, déco et lumière', light: '#E1D3BE', dark: '#352B1F', ink: '#5A4127', inkDark: '#E8DAC6', art: ['Couch and lamp', 'Potted plant', 'Light bulb'] },
  alimentation: { tagline: 'Produits frais et du terroir', light: '#D6E5CE', dark: '#22311E', ink: '#2F5324', inkDark: '#D9E8D1', art: ['Basket', 'Pineapple', 'Mango'] },
  sport: { tagline: 'Baskets, ballons et équipement', light: '#F0D6B8', dark: '#3D2A17', ink: '#6B3E12', inkDark: '#F2DCC0', art: ['Running shoe', 'Soccer ball', 'Basketball'] },
};

/** Univers « Autres » (couleur ivoire minéral) : pour les catégories ajoutées plus tard. */
export const OTHER_COLOR = { light: '#E9E5DC', dark: '#2E2B26', ink: '#4A4237', inkDark: '#ECE7DD' };

/** Réglages modifiables depuis app_config (« categories »). Tout champ absent garde son défaut. */
export interface UniverseConfig {
  order?: CategoryId[];
  hidden?: CategoryId[];
  unavailable?: CategoryId[];
  featured?: CategoryId[];
  sizes?: Partial<Record<CategoryId, BentoSize>>;
  colors?: Partial<Record<CategoryId, string>>;
  taglines?: Partial<Record<CategoryId, string>>;
  /** Noms d'illustrations Fluent 3D (« Handbag ») ou adresses https d'images détourées. */
  illustrations?: Partial<Record<CategoryId, string[]>>;
}

const IDS = CATEGORIES.map((c) => c.id);
const isId = (v: unknown): v is CategoryId => IDS.includes(v as CategoryId);
const HEX = /^#[0-9a-f]{6}$/i;
const SIZES: BentoSize[] = ['tall', 'wide', 'square'];

function ids(v: unknown): CategoryId[] {
  return Array.isArray(v) ? [...new Set(v.filter(isId))] : [];
}
function record<T>(v: unknown, ok: (x: unknown) => x is T): Partial<Record<CategoryId, T>> {
  if (!v || typeof v !== 'object') return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k, x]) => isId(k) && ok(x))) as Partial<Record<CategoryId, T>>;
}

/** Réglages venus de la base : tout ce qui est invalide est ignoré. */
export function sanitizeUniverseConfig(raw: unknown): UniverseConfig {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  return {
    order: ids(r.order),
    hidden: ids(r.hidden),
    unavailable: ids(r.unavailable),
    featured: ids(r.featured),
    sizes: record(r.sizes, (x): x is BentoSize => SIZES.includes(x as BentoSize)),
    colors: record(r.colors, (x): x is string => typeof x === 'string' && HEX.test(x)),
    taglines: record(r.taglines, (x): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= 60),
    illustrations: record(r.illustrations, (x): x is string[] => Array.isArray(x) && x.length > 0 && x.length <= 3 && x.every((s) => typeof s === 'string' && s.length < 300)),
  };
}

export const useUniverseConfig = create<{ config: UniverseConfig; loaded: boolean; load: () => Promise<void> }>((set) => ({
  config: {},
  loaded: false,
  load: async () => {
    if (!supabase) return set({ loaded: true });
    const { data, error } = await supabase.from('app_config').select('value').eq('key', 'categories').maybeSingle();
    set({ config: !error && data ? sanitizeUniverseConfig(data.value) : {}, loaded: true });
  },
}));

const artUrl = (s: string) => (s.startsWith('https://') ? s : art3d(s));

function build(c: Category, cfg: UniverseConfig): Universe {
  const d = DEFAULTS[c.id];
  const custom = cfg.colors?.[c.id];
  return {
    id: c.id,
    name: c.name,
    tagline: cfg.taglines?.[c.id] ?? d?.tagline ?? '',
    color: custom && !isDark ? custom : isDark ? (d?.dark ?? OTHER_COLOR.dark) : (d?.light ?? OTHER_COLOR.light),
    ink: isDark ? (d?.inkDark ?? OTHER_COLOR.inkDark) : (d?.ink ?? OTHER_COLOR.ink),
    art: (cfg.illustrations?.[c.id] ?? d?.art ?? ['Shopping bags']).map(artUrl),
    size: cfg.sizes?.[c.id],
    featured: !!cfg.featured?.includes(c.id),
    hidden: !!cfg.hidden?.includes(c.id),
    unavailable: !!cfg.unavailable?.includes(c.id),
  };
}

/** Tous les univers, dans l'ordre choisi (puis l'ordre par défaut), masqués compris. */
export function universes(cfg: UniverseConfig): Universe[] {
  const order = [...(cfg.order ?? []), ...IDS.filter((id) => !cfg.order?.includes(id))];
  return order.map((id) => build(CATEGORIES.find((c) => c.id === id)!, cfg));
}

export function universeFor(id: string, cfg: UniverseConfig): Universe | undefined {
  const c = CATEGORIES.find((x) => x.id === id);
  return c ? build(c, cfg) : undefined;
}

/* ───────────── Grille Bento ───────────── */

export type BentoRow =
  | { kind: 'hero'; tall: Universe; side: [Universe, Universe]; mirror: boolean }
  | { kind: 'wide'; item: Universe }
  | { kind: 'pair'; items: [Universe, Universe] };

/**
 * Compose la grille selon le nombre d'univers : une grande carte haute avec deux carrées,
 * une carte pleine largeur, puis la composition inverse, des paires… sans répétition
 * visible. Les tailles choisies par l'équipe (« tall », « wide », « square ») sont respectées
 * quand c'est possible ; les univers mis en avant passent en premier.
 */
export function bentoRows(list: Universe[]): BentoRow[] {
  const queue = [...list.filter((u) => u.featured), ...list.filter((u) => !u.featured)];
  const rows: BentoRow[] = [];
  const pattern: ('hero' | 'wide' | 'pair')[] = ['hero', 'wide', 'hero', 'pair', 'wide', 'pair'];
  let step = 0;
  let heroes = 0;

  const takeSmall = () => {
    const i = queue.findIndex((u) => u.size !== 'wide' && u.size !== 'tall');
    return i >= 0 ? queue.splice(i, 1)[0] : queue.shift();
  };

  while (queue.length) {
    const next = queue[0];
    // Taille imposée par l'équipe pour la prochaine carte.
    let kind = next.size === 'wide' ? 'wide' : next.size === 'tall' ? 'hero' : pattern[step % pattern.length];
    if (kind === 'hero' && queue.length < 3) kind = queue.length === 2 ? 'pair' : 'wide';
    if (kind === 'pair' && queue.length < 2) kind = 'wide';

    if (kind === 'wide') rows.push({ kind: 'wide', item: queue.shift()! });
    else if (kind === 'pair') {
      const a = queue.shift()!;
      rows.push({ kind: 'pair', items: [a, takeSmall()!] });
    } else {
      const tall = queue.shift()!;
      rows.push({ kind: 'hero', tall, side: [takeSmall()!, takeSmall()!], mirror: heroes % 2 === 1 });
      heroes += 1;
    }
    step += 1;
  }
  return rows;
}
