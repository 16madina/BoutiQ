import { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';

/**
 * Animations BoutiQ : rapides (200–400 ms), à ressort doux, jamais bloquantes.
 * Toutes passent par ces réglages et s'arrêtent si la personne a demandé moins d'animations.
 */
export const springs = {
  /** Appui sur une carte ou un bouton. */
  press: { damping: 18, stiffness: 320, mass: 0.6 },
  /** Sélection (pastille, onglet, contour). */
  select: { damping: 16, stiffness: 260 },
  /** Petit rebond de confirmation (favori, panier). */
  pop: { damping: 8, stiffness: 400 },
} as const;

export const durations = { fast: 180, base: 280, slow: 380 } as const;

/** Délai d'apparition en cascade (index de l'élément), plafonné pour ne jamais faire attendre. */
export const stagger = (index: number, step = 60) => Math.min(index, 8) * step;

/** Apparition d'une section : glisse légèrement vers le haut ; rien si moins d'animations. */
export function useEnter(index = 0) {
  const reduce = useReducedMotion();
  return reduce ? undefined : FadeInDown.delay(stagger(index)).duration(durations.slow);
}

/** Simple fondu (contenu qui change sur place : prix, quantité). */
export function useFade() {
  const reduce = useReducedMotion();
  return reduce ? undefined : FadeIn.duration(durations.fast);
}

export { useReducedMotion };
