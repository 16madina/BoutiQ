import { ChevronDown, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

import { durations, useReducedMotion } from '../motion';

/**
 * Section extensible (« À propos », « Caractéristiques », « Livraison »…) : un titre avec icône,
 * un résumé facultatif, et le contenu qui s'ouvre en fondu. Le chevron pivote.
 */
export function Collapsible({ title, icon: Icon, summary, defaultOpen = false, children }: { title: string; icon?: LucideIcon; summary?: string; defaultOpen?: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(defaultOpen);
  const turn = useSharedValue(defaultOpen ? 1 : 0);
  useEffect(() => {
    turn.value = reduce ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: durations.base });
  }, [open, reduce, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));

  return (
    <Animated.View layout={reduce ? undefined : LinearTransition.duration(durations.base)} style={styles.card}>
      <Pressable
        onPress={() => {
          haptics.selection();
          setOpen((v) => !v);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.head, pressed && { opacity: 0.7 }]}
      >
        {Icon ? (
          <View style={styles.icon}>
            <Icon size={18} strokeWidth={1.8} color={colors.cognac} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {summary && !open ? (
            <Text style={styles.summary} numberOfLines={1}>
              {summary}
            </Text>
          ) : null}
        </View>
        <Animated.View style={chevron}>
          <ChevronDown size={20} strokeWidth={1.9} color={colors.textSecondary} />
        </Animated.View>
      </Pressable>
      {open ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(durations.base)} exiting={reduce ? undefined : FadeOut.duration(durations.fast)} style={styles.body}>
          {children}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 15 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint },
  title: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
  summary: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  body: { paddingHorizontal: 16, paddingBottom: 16 },
});
