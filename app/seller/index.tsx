import { router, useFocusEffect } from 'expo-router';
import { Paintbrush } from 'lucide-react-native';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTabBarSpace } from '@/components/FloatingTabBar';
import { PressableScale } from '@/components/PressableScale';
import { AddProductFab } from '@/components/seller/AddProductFab';
import { SpaceSwitchPill } from '@/components/seller/SpaceSwitch';
import { StatusBadge } from '@/components/seller/StatusBadge';
import { StorefrontScreen } from '@/components/storefront/StorefrontScreen';
import { useSeller } from '@/store/useSeller';
import { useSellerOrders } from '@/store/useSellerOrders';
import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

/**
 * Accueil de l'espace vendeur : la boutique elle-même, telle que les clients la voient (son « site »).
 * Au-dessus, seulement le statut, « Modifier » et le passage acheteur / vendeur.
 * Les commandes à traiter sont sur l'onglet Commandes (pastille), l'argent dans le portefeuille.
 */
export default function SellerHome() {
  const insets = useSafeAreaInsets();
  const bottomSpace = useTabBarSpace();
  // Petit écran : le bouton « Modifier » garde seulement son icône, pour que le statut tienne sur une ligne.
  const narrow = useWindowDimensions().width < 390;
  const store = useSeller((s) => s.store);
  const productCount = useSeller((s) => s.products.length);

  // Commandes à traiter : pastille sur l'onglet Commandes, tenue à jour ici.
  useFocusEffect(
    useCallback(() => {
      useSellerOrders.getState().refresh();
    }, []),
  );

  if (!store) return null;
  const needsReview = store.status === 'draft' || store.status === 'rejected';

  return (
    <View style={styles.screen}>
      <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
        <View style={styles.barRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.kicker} numberOfLines={1}>
              Ma boutique en ligne
            </Text>
            {/* Boutique à faire vérifier : toucher le statut ouvre la vérification. */}
            <Pressable onPress={() => needsReview && router.push('/verification')} disabled={!needsReview} accessibilityRole={needsReview ? 'button' : undefined} style={{ alignSelf: 'flex-start' }}>
              <StatusBadge status={store.status} />
            </Pressable>
          </View>
          <PressableScale
            onPress={() => {
              haptics.light();
              router.push('/customize');
            }}
            activeScale={0.94}
            style={[styles.edit, narrow && styles.editNarrow]}
            accessibilityRole="button"
            accessibilityLabel="Modifier ma boutique"
          >
            <Paintbrush size={15} color={colors.white} strokeWidth={2} />
            {!narrow && <Text style={styles.editText}>Modifier</Text>}
          </PressableScale>
          <SpaceSwitchPill to="buyer" />
        </View>
      </View>

      <StorefrontScreen id={store.slug} owner bottomInset={bottomSpace + (productCount > 0 ? 64 : 0)} />
      {productCount > 0 && <AddProductFab />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  bar: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 10,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kicker: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 13, borderRadius: radii.pill, backgroundColor: colors.buttonPrimary },
  editNarrow: { width: 36, paddingHorizontal: 0, justifyContent: 'center' },
  editText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.white },
});
