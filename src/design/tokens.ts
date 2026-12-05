/**
 * Jetons du Design System BoutiQ (référence : la page d'accueil).
 *
 * Les valeurs de base restent dans src/theme (couleurs claires/sombres, polices, rayons,
 * ombres) ; ce fichier les rassemble et ajoute les niveaux de texte éditoriaux et les
 * réglages d'animation. Les écrans importent depuis '@/design'.
 */
import { colors, fonts, gradients, layout, radii, shadows, spacing, typography } from '@/theme';
import { ACCENT_CYCLE, accents, pastel } from '@/theme/accents';

export { ACCENT_CYCLE, accents, colors, fonts, gradients, layout, pastel, radii, shadows, spacing, typography };

/** Hiérarchie de texte éditoriale (titres Playfair, prix forts, sur-titres en capitales). */
export const text = {
  /** Grand titre éditorial : nom de produit, titres de section magazine. */
  display: { fontFamily: fonts.serif, fontSize: 27, lineHeight: 33, color: colors.text },
  /** Titre de section (« Tendances du moment »). */
  section: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.text },
  /** Sur-titre en capitales espacées, couleur caramel. */
  kicker: { fontFamily: fonts.semibold, fontSize: 10.5, letterSpacing: 1.8, color: colors.caramel },
  /** Prix mis en avant. */
  priceHero: { fontFamily: fonts.extrabold, fontSize: 30, letterSpacing: -1, color: colors.text },
  priceHeroCurrency: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  /** Texte courant. */
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: colors.textBody },
  /** Libellé d'un réglage (« Taille », « Couleur »). */
  label: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  caption: typography.caption,
} as const;

/** Rayons « signature » : grandes cartes et feuilles très arrondies. */
export const shape = {
  card: radii.lg,
  hero: radii.xl,
  /** Haut des feuilles qui chevauchent une photo (fiche produit, bottom sheets). */
  sheet: 30,
  pill: radii.pill,
} as const;

/** États de disponibilité (pastille de stock). */
export const stockTone = {
  ok: { fg: colors.success, bg: colors.successBg },
  low: { fg: '#A15C12', bg: '#FBEBD3' },
  out: { fg: colors.promo, bg: colors.dangerBg },
} as const;
