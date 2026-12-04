import { isDark } from '@/theme';

/**
 * Couleurs d'accent de l'accueil, en complément de l'ivoire, du champagne et du caramel :
 * elles donnent à chaque collection ou campagne sa propre personnalité.
 */
export const accents = {
  emerald: '#1E5B47',
  terracotta: '#B0502A',
  bordeaux: '#76202C',
  deepBlue: '#1E3A5C',
  chocolate: '#3A281C',
  caramel: '#A8692F',
  night: '#16110D',
} as const;

export type AccentName = keyof typeof accents;

/** Suite d'accents utilisée pour varier les cartes d'une même section. */
export const ACCENT_CYCLE: AccentName[] = ['emerald', 'terracotta', 'deepBlue', 'bordeaux', 'caramel', 'chocolate'];

/** Fonds pastel des tuiles de catégories (une teinte par rayon), adaptés au mode sombre. */
export function pastel(light: string, dark: string) {
  return isDark ? dark : light;
}
