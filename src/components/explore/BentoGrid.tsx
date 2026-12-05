import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ArrowUpRight } from 'lucide-react-native';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { PressableScale } from '@/components/PressableScale';
import { durations, stagger, useReducedMotion } from '@/design/motion';
import type { BentoRow, Universe } from '@/explore/universes';
import { colors, fonts, radii, shadows } from '@/theme';
import { haptics } from '@/utils/haptics';

export const BENTO_GAP = 12;

/** Objet 3D qui flotte doucement (immobile si moins d'animations demandé). */
export function FloatingArt({ uri, size, delay = 0, style }: { uri: string; size: number; delay?: number; style?: ViewStyle }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    y.value = withDelay(delay, withRepeat(withSequence(withTiming(-5, { duration: 1800, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.quad) })), -1, false));
  }, [reduce, delay, y]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style, animated]}>
      <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" cachePolicy="memory-disk" transition={220} accessibilityIgnoresInvertColors />
    </Animated.View>
  );
}

type Shape = 'tall' | 'wide' | 'square';

/** Disposition des objets 3D selon la forme de la carte : ils peuvent dépasser un peu, jamais sur le texte. */
function Arts({ u, shape, w, h }: { u: Universe; shape: Shape; w: number; h: number }) {
  const [main, second, third] = u.art;
  if (shape === 'wide') {
    const s = Math.min(h * 0.92, w * 0.42);
    return (
      <>
        <FloatingArt uri={main} size={s} style={{ right: 10, bottom: -s * 0.06 }} />
        {second ? <FloatingArt uri={second} size={s * 0.52} delay={500} style={{ right: s * 0.78, bottom: 8 }} /> : null}
      </>
    );
  }
  if (shape === 'tall') {
    const s = w * 0.86;
    return (
      <>
        <FloatingArt uri={main} size={s} style={{ right: -s * 0.1, bottom: h * 0.2 }} />
        {second ? <FloatingArt uri={second} size={s * 0.48} delay={400} style={{ left: 46, bottom: 6 }} /> : null}
        {third ? <FloatingArt uri={third} size={s * 0.42} delay={900} style={{ right: 8, bottom: 6 }} /> : null}
      </>
    );
  }
  const s = Math.min(w, h) * 0.66;
  return (
    <>
      <FloatingArt uri={main} size={s} style={{ right: -s * 0.08, bottom: -s * 0.04 }} />
      {second ? <FloatingArt uri={second} size={s * 0.46} delay={600} style={{ right: s * 0.62, bottom: 6 }} /> : null}
    </>
  );
}

/** Carte d'univers : couleur propre, objets 3D, nom en Playfair, accroche, flèche « ouvrir ». */
export function UniverseCard({ u, shape, width, height, count, index }: { u: Universe; shape: Shape; width: number; height: number; count: number; index: number }) {
  const reduce = useReducedMotion();
  const open = () => {
    haptics.selection();
    router.push({ pathname: '/category/[id]', params: { id: u.id } });
  };
  const showTagline = shape !== 'square' || width > 200;
  const label = `${u.name}, ${count > 0 ? `${count} article${count > 1 ? 's' : ''}` : 'bientôt disponible'}`;
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(stagger(index, 70)).duration(durations.slow)}>
      <PressableScale onPress={open} activeScale={0.97} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Ouvre l’univers" style={[styles.card, { width, height, backgroundColor: u.color }]}>
        {/* Dégradé et reflet doux : donnent du volume au fond pastel. */}
        <LinearGradient colors={['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0.7, y: 0.8 }} style={StyleSheet.absoluteFill} />
        <View style={styles.glow} />
        <Arts u={u} shape={shape} w={width} h={height} />
        <View style={[styles.text, shape === 'wide' && { maxWidth: width * 0.52 }]}>
          <Text style={[styles.name, { color: u.ink }, shape === 'tall' && styles.nameBig, shape === 'square' && width < 190 && styles.nameSmall]} numberOfLines={shape === 'square' ? 1 : 2} adjustsFontSizeToFit minimumFontScale={0.8}>
            {u.name}
          </Text>
          {showTagline && u.tagline ? (
            <Text style={[styles.tagline, { color: u.ink }]} numberOfLines={2}>
              {u.tagline}
            </Text>
          ) : null}
          {count === 0 ? <Text style={[styles.soon, { color: u.ink }]}>Bientôt</Text> : null}
        </View>
        <View style={styles.arrow}>
          <ArrowUpRight size={16} strokeWidth={2.2} color={u.ink} />
        </View>
      </PressableScale>
    </Animated.View>
  );
}

/** Grille Bento : compositions variées calculées selon le nombre d'univers et la largeur. */
export function BentoGrid({ rows, width, counts }: { rows: BentoRow[]; width: number; counts: Record<string, number> }) {
  const half = (width - BENTO_GAP) / 2;
  const square = Math.min(half, 230);
  let i = 0;
  const card = (u: Universe, shape: Shape, w: number, h: number) => <UniverseCard key={u.id} u={u} shape={shape} width={w} height={h} count={counts[u.id] ?? 0} index={i++} />;

  return (
    <View style={{ gap: BENTO_GAP }}>
      {rows.map((row, r): ReactNode => {
        if (row.kind === 'wide') return <View key={r}>{card(row.item, 'wide', width, Math.min(150, width * 0.4))}</View>;
        if (row.kind === 'pair')
          return (
            <View key={r} style={styles.row}>
              {card(row.items[0], 'square', half, square)}
              {card(row.items[1], 'square', half, square)}
            </View>
          );
        const tallCard = card(row.tall, 'tall', half, square * 2 + BENTO_GAP);
        const side = (
          <View style={{ gap: BENTO_GAP }}>
            {card(row.side[0], 'square', half, square)}
            {card(row.side[1], 'square', half, square)}
          </View>
        );
        return (
          <View key={r} style={styles.row}>
            {row.mirror ? side : tallCard}
            {row.mirror ? tallCard : side}
          </View>
        );
      })}
    </View>
  );
}

/** Petite carte complémentaire (Boutiques, Bons plans) : fond ivoire, objet 3D, lien. */
export function SmallCard({ title, subtitle, art, onPress, width, tint, index }: { title: string; subtitle: string; art: string; onPress: () => void; width: number; tint: string; index: number }) {
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(stagger(index, 70)).duration(durations.slow)}>
      <PressableScale
        onPress={() => {
          haptics.selection();
          onPress();
        }}
        activeScale={0.97}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${subtitle}`}
        style={[styles.small, { width }]}
      >
        <View style={[styles.smallArt, { backgroundColor: tint }]}>
          <Image source={{ uri: art }} style={{ width: 34, height: 34 }} contentFit="contain" cachePolicy="memory-disk" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.smallTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.smallSub} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: BENTO_GAP },
  card: { borderRadius: 28, overflow: 'hidden', ...shadows.soft },
  glow: { position: 'absolute', top: 10, left: 12, width: 60, height: 22, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.35)', transform: [{ rotate: '-14deg' }] },
  text: { position: 'absolute', left: 16, top: 16, right: 14 },
  name: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 24, letterSpacing: -0.2 },
  nameBig: { fontSize: 25, lineHeight: 29 },
  nameSmall: { fontSize: 18, lineHeight: 22 },
  tagline: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 17, marginTop: 4, opacity: 0.82 },
  soon: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 9, paddingVertical: 3, borderRadius: radii.pill, overflow: 'hidden', fontFamily: fonts.semibold, fontSize: 11.5, backgroundColor: 'rgba(255,255,255,0.55)' },
  // Flèche « ouvrir » en bas à gauche : laisse toute la largeur au nom.
  arrow: { position: 'absolute', bottom: 12, left: 12, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.6)' },
  small: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 22, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadows.soft },
  smallArt: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  smallTitle: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  smallSub: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary, marginTop: 1 },
});
