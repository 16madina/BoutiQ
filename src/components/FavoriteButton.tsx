import { Heart } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { GlassBackdrop } from '@/design/components/GlassIconButton';
import { useIsFavorite, useShop } from '@/store/useShop';
import { colors, shadows } from '@/theme';
import { haptics } from '@/utils/haptics';

interface Props {
  productId: string;
  size?: number;
  /** Verre dépoli (sur une grande photo). */
  glass?: boolean;
  /** Sans fond (posé dans une capsule qui a déjà le sien). */
  bare?: boolean;
}

const SPARKS = 6;

/** Petite étincelle qui jaillit autour du cœur. */
function Spark({ burst, index, radius }: { burst: SharedValue<number>; index: number; radius: number }) {
  const angle = (index / SPARKS) * Math.PI * 2 - Math.PI / 2;
  const style = useAnimatedStyle(() => {
    const d = interpolate(burst.value, [0, 1], [radius * 0.35, radius * 1.05]);
    return {
      opacity: interpolate(burst.value, [0, 0.15, 1], [0, 1, 0]),
      transform: [{ translateX: Math.cos(angle) * d }, { translateY: Math.sin(angle) * d }, { scale: interpolate(burst.value, [0, 1], [1, 0.4]) }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.spark, index % 2 ? { backgroundColor: colors.gold } : null, style]} />;
}

export function FavoriteButton({ productId, size = 34, glass, bare }: Props) {
  const isFavorite = useIsFavorite(productId);
  const toggleFavorite = useShop((s) => s.toggleFavorite);
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const burst = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const onPress = () => {
    const nowFavorite = toggleFavorite(productId);
    if (nowFavorite) haptics.medium();
    else haptics.light();
    if (reduce) return;
    scale.value = withSequence(withSpring(nowFavorite ? 1.32 : 0.85, { damping: 8, stiffness: 400 }), withSpring(1, { damping: 10, stiffness: 260 }));
    if (nowFavorite) {
      burst.value = 0;
      burst.value = withTiming(1, { duration: 520 });
    }
  };

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: isFavorite }}
      accessibilityLabel={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      style={[styles.button, { width: size, height: size, borderRadius: size / 2 }, (glass || bare) && { backgroundColor: 'transparent' }, bare && styles.bare]}
    >
      {glass ? <GlassBackdrop radius={size / 2} /> : null}
      <View pointerEvents="none" style={styles.sparks}>
        {Array.from({ length: SPARKS }, (_, i) => (
          <Spark key={i} burst={burst} index={i} radius={size * 0.75} />
        ))}
      </View>
      <Animated.View style={animatedStyle}>
        <Heart size={size * 0.53} strokeWidth={1.8} color={isFavorite ? colors.favorite : colors.text} fill={isFavorite ? colors.favorite : 'transparent'} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: colors.overlayLight,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.button,
  },
  bare: { shadowOpacity: 0, elevation: 0, boxShadow: 'none' } as never,
  sparks: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', left: '50%', top: '50%' },
  spark: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: colors.favorite },
});
