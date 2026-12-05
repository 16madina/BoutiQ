import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { GlassSurface } from '@/components/GlassSurface';
import { PressableScale } from '@/components/PressableScale';
import { shadows } from '@/theme';

interface Props {
  onPress: () => void;
  accessibilityLabel: string;
  children: ReactNode;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Bouton rond en verre dépoli, posé sur une photo (fiche produit, galeries).
 * Flou + voile ivoire + liseré clair + ombre douce : lisible sur les photos claires comme foncées.
 */
export function GlassIconButton({ onPress, accessibilityLabel, children, size = 42, style }: Props) {
  return (
    <PressableScale
      onPress={onPress}
      activeScale={0.88}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[styles.base, { width: size, height: size, borderRadius: size / 2 }, style]}
    >
      <GlassBackdrop radius={size / 2} />
      {/* Enveloppé dans une View : sur le web, le verre positionné passerait devant l'icône. */}
      <View style={styles.content}>{children}</View>
    </PressableScale>
  );
}

/** Fond verre d'un bouton rond (réutilisé par les boutons favori et panier). */
export function GlassBackdrop({ radius }: { radius: number }) {
  return (
    <>
      <GlassSurface borderRadius={radius} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, { borderRadius: radius }]} />
    </>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', ...shadows.button },
  content: { alignItems: 'center', justifyContent: 'center' },
  rim: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.7)' },
});
