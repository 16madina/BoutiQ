import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { CATEGORY_3D, type Category3D } from '@/data/category3d';
import { CATEGORIES } from '@/data/demo';
import { colors, fonts, spacing } from '@/theme';
import { haptics } from '@/utils/haptics';

const TILE = 70;
const OBJECT = 62;

/**
 * Tuile de catégorie : un objet 3D qui dépasse de son fond pastel, avec une ombre douce.
 * Au toucher, l'objet se soulève et pivote légèrement (immobile si moins d'animations demandé).
 */
function Tile({ label, art, onPress }: { label: string; art: Category3D; onPress: () => void }) {
  const reduce = useReducedMotion();
  const lift = useSharedValue(0);
  const objectStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.value * 6 }, { scale: 1 + lift.value * 0.1 }, { rotate: `${-lift.value * 6}deg` }],
  }));
  const tileStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - lift.value * 0.04 }] }));

  const pressIn = () => {
    if (!reduce) lift.value = withSpring(1, { damping: 12, stiffness: 320 });
  };
  const pressOut = () => {
    if (!reduce) lift.value = withSpring(0, { damping: 9, stiffness: 220 });
  };
  const press = () => {
    haptics.selection();
    if (!reduce) lift.value = withSequence(withTiming(1, { duration: 90 }), withSpring(0, { damping: 8, stiffness: 200 }));
    onPress();
  };

  return (
    <Pressable onPressIn={pressIn} onPressOut={pressOut} onPress={press} accessibilityRole="button" accessibilityLabel={label} style={styles.item}>
      <Animated.View style={[styles.tile, { backgroundColor: art.background }, tileStyle]}>
        <View style={styles.glow} />
        <View style={styles.shadow} />
        <Animated.View style={[styles.object, objectStyle]}>
          <Image source={{ uri: art.main }} style={styles.main} contentFit="contain" cachePolicy="memory-disk" transition={200} accessibilityIgnoresInvertColors />
          {art.extra ? <Image source={{ uri: art.extra }} style={styles.extra} contentFit="contain" cachePolicy="memory-disk" transition={200} /> : null}
        </Animated.View>
      </Animated.View>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Catégories défilantes : objets 3D sur fonds pastel, une teinte par rayon. */
export function CategoryCarousel() {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.content} decelerationRate="fast">
      {CATEGORIES.map((c) => (
        <Tile key={c.id} label={c.name} art={CATEGORY_3D[c.id] ?? CATEGORY_3D.plus} onPress={() => router.push({ pathname: '/search', params: { category: c.id } })} />
      ))}
      <Tile label="Plus" art={CATEGORY_3D.plus} onPress={() => router.navigate('/categories')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Place au-dessus des tuiles : les objets dépassent de leur fond.
  content: { paddingHorizontal: spacing.screen - 4, gap: 6, paddingTop: 14, paddingBottom: 4 },
  item: { width: 80, alignItems: 'center' },
  tile: { width: TILE, height: TILE, borderRadius: 24, alignItems: 'center', justifyContent: 'flex-end' },
  // Reflet lumineux en haut à gauche : donne du volume au fond.
  glow: { position: 'absolute', top: 6, left: 8, width: 30, height: 14, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.45)', transform: [{ rotate: '-18deg' }] },
  // Ombre portée de l'objet sur son fond.
  shadow: { position: 'absolute', bottom: 8, width: 34, height: 7, borderRadius: 20, backgroundColor: 'rgba(58,40,28,0.1)' },
  object: { position: 'absolute', bottom: 6, width: OBJECT, height: OBJECT, alignItems: 'center', justifyContent: 'center' },
  main: { width: OBJECT, height: OBJECT, marginTop: -16 },
  extra: { position: 'absolute', right: -8, bottom: -4, width: 30, height: 30 },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.text, marginTop: 8, letterSpacing: -0.1 },
});
