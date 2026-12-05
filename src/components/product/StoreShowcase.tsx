import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ArrowRight, BadgeCheck, MessageCircle } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { feedProducts, getCategory } from '@/api/catalog';
import { FollowButton } from '@/components/FollowButton';
import { PressableScale } from '@/components/PressableScale';
import { StoreAvatar } from '@/components/StoreAvatar';
import { text } from '@/design/tokens';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import type { CategoryId, Store } from '@/types';
import { storeBannerUri } from '@/utils/images';

const COVER = 92;

/**
 * Carte compacte du vendeur dans la fiche produit : bannière, logo, nom (badge si vérifiée),
 * spécialité et ville, puis Voir la boutique / Suivre / Écrire. Ses autres produits sont
 * montrés plus bas (« Dans la même boutique »), pas ici.
 */
export function StoreShowcase({ store, own, onMessage }: { store: Store; excludeId?: string; own: boolean; onMessage?: () => void }) {
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 760) - spacing.screen * 2;
  const cover = storeBannerUri(store, inner, COVER / inner);
  const accent = store.logoColor || colors.caramel;

  // Spécialité : le rayon où la boutique a le plus de produits.
  const specialty = useMemo(() => {
    const tally = new Map<CategoryId, number>();
    for (const p of feedProducts({ sort: 'relevance' })) if (p.storeId === store.id) tally.set(p.categoryId, (tally.get(p.categoryId) ?? 0) + 1);
    const main = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return main ? getCategory(main)?.name : undefined;
  }, [store.id]);

  const open = () => router.push({ pathname: '/store/[id]', params: { id: store.id } });
  const meta = [specialty, [store.city, store.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');

  return (
    <View style={styles.card}>
      <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`Voir la boutique ${store.name}`}>
        <View style={{ height: COVER, backgroundColor: accent }}>
          {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={220} /> : null}
          <LinearGradient colors={['rgba(16,10,6,0)', 'rgba(16,10,6,0.45)']} style={StyleSheet.absoluteFill} />
          <Text style={styles.kicker}>LA BOUTIQUE</Text>
        </View>
        <View style={styles.identity}>
          <View style={styles.logo}>
            <StoreAvatar store={store} size={56} />
          </View>
          <View style={{ flex: 1, paddingTop: 8 }}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {store.name}
              </Text>
              {store.verified ? <BadgeCheck size={17} color={accent} strokeWidth={2.2} accessibilityLabel="Boutique vérifiée" /> : null}
            </View>
            {meta ? (
              <Text style={styles.meta} numberOfLines={1}>
                {meta}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>

      <View style={styles.actions}>
        <PressableScale onPress={open} accessibilityRole="button" style={[styles.visit, { backgroundColor: accent }]}>
          {/* Enveloppé dans une View : l'icône reste au-dessus du fond sur le web. */}
          <View style={styles.visitContent}>
            <Text style={styles.visitText}>Voir la boutique</Text>
            <ArrowRight size={16} strokeWidth={2.2} color={colors.white} />
          </View>
        </PressableScale>
        {!own ? <FollowButton storeId={store.id} compact /> : null}
        {!own && onMessage ? (
          <PressableScale onPress={onMessage} accessibilityRole="button" accessibilityLabel="Écrire au vendeur" style={styles.message}>
            <View>
              <MessageCircle size={18} strokeWidth={1.9} color={colors.text} />
            </View>
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingBottom: 14, ...shadows.soft },
  kicker: { ...text.kicker, position: 'absolute', left: 14, top: 12, color: 'rgba(255,248,238,0.92)' },
  identity: { flexDirection: 'row', gap: 12, paddingHorizontal: 14 },
  logo: { marginTop: -26, borderRadius: 36, borderWidth: 3, borderColor: colors.surface, alignSelf: 'flex-start' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontFamily: fonts.serif, fontSize: 19, color: colors.text },
  meta: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, marginTop: 12 },
  visit: { flex: 1, height: 42, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  visitContent: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  visitText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  message: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backgroundAlt, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
