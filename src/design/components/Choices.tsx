import { Check, Minus, Plus } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

import { springs, useFade, useReducedMotion } from '../motion';

/* --------------------------------------------------------------- Pastille de couleur */

/** Couleur claire (blanc, crème…) : coche foncée et liseré visible. */
function isLight(hex: string) {
  const h = hex.replace('#', '');
  if (h.length < 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 190;
}

/**
 * Pastille de couleur ronde ; la couleur choisie reçoit un contour animé (qui s'ouvre en ressort).
 * Sans code couleur connu, la pastille affiche l'initiale du nom.
 */
export function ColorSwatch({ name, hex, selected, onPress, size = 38 }: { name: string; hex?: string; selected: boolean; onPress?: () => void; size?: number }) {
  const reduce = useReducedMotion();
  const ring = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    ring.value = reduce ? (selected ? 1 : 0) : withSpring(selected ? 1 : 0, springs.select);
  }, [selected, reduce, ring]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value, transform: [{ scale: 0.8 + ring.value * 0.2 }] }));
  const light = hex ? isLight(hex) : true;
  const outer = size + 10;
  return (
    <Pressable
      onPress={
        onPress
          ? () => {
              haptics.selection();
              onPress();
            }
          : undefined
      }
      disabled={!onPress}
      accessibilityRole={onPress ? 'radio' : undefined}
      accessibilityState={{ selected }}
      accessibilityLabel={`Couleur ${name}`}
      style={[styles.swatchWrap, { width: outer, height: outer }]}
    >
      <Animated.View style={[styles.ring, { width: outer, height: outer, borderRadius: outer / 2 }, ringStyle]} />
      <View style={[styles.swatch, { width: size, height: size, borderRadius: size / 2, backgroundColor: hex ?? colors.backgroundAlt }, light && styles.swatchLight]}>
        {selected ? <Check size={size * 0.42} strokeWidth={2.6} color={light ? colors.text : colors.white} /> : !hex ? <Text style={styles.initial}>{name.charAt(0)}</Text> : null}
      </View>
    </Pressable>
  );
}

/* --------------------------------------------------------------------- Puce (taille) */

/** Puce arrondie pour une taille ou une option ; état choisi plein, état indisponible barré. */
export function ChoiceChip({ label, detail, selected, disabled, onPress }: { label: string; detail?: string; selected: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, disabled && styles.chipOff, pressed && !selected && { opacity: 0.7 }]}
    >
      <Text style={[styles.chipText, selected && { color: colors.white }, disabled && styles.chipTextOff]}>{label}</Text>
      {detail ? <Text style={[styles.chipDetail, selected && { color: 'rgba(255,255,255,0.8)' }]}>{detail}</Text> : null}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Quantité */

/** Sélecteur de quantité compact ; le chiffre change en fondu, bornes respectant le stock. */
export function QuantityStepper({ value, min = 1, max, onChange }: { value: number; min?: number; max: number; onChange: (n: number) => void }) {
  const fade = useFade();
  const step = (d: number) => {
    const next = Math.min(max, Math.max(min, value + d));
    if (next !== value) {
      haptics.selection();
      onChange(next);
    }
  };
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => step(-1)} disabled={value <= min} accessibilityRole="button" accessibilityLabel="Diminuer la quantité" style={[styles.stepButton, value <= min && { opacity: 0.35 }]}>
        <Minus size={16} strokeWidth={2.2} color={colors.text} />
      </Pressable>
      <Animated.Text key={value} entering={fade} style={styles.stepValue} accessibilityLabel={`Quantité : ${value}`}>
        {value}
      </Animated.Text>
      <Pressable onPress={() => step(1)} disabled={value >= max} accessibilityRole="button" accessibilityLabel="Augmenter la quantité" style={[styles.stepButton, value >= max && { opacity: 0.35 }]}>
        <Plus size={16} strokeWidth={2.2} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  swatchWrap: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2, borderColor: colors.caramel },
  swatch: { alignItems: 'center', justifyContent: 'center' },
  swatchLight: { borderWidth: 1, borderColor: colors.border },
  initial: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
  chip: { minWidth: 52, height: 46, paddingHorizontal: 16, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary },
  chipOff: { opacity: 0.45 },
  chipText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  chipTextOff: { textDecorationLine: 'line-through' },
  chipDetail: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.textSecondary, marginTop: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', height: 46, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 4 },
  stepButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backgroundAlt },
  stepValue: { minWidth: 34, textAlign: 'center', fontFamily: fonts.bold, fontSize: 16, color: colors.text },
});
