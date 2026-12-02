import { router, useFocusEffect } from 'expo-router';
import { BadgeCheck, Bell, Flag, Megaphone, Package, ShieldCheck, Sparkles, TriangleAlert, Truck, Wallet } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { fetchNotifications, markNotificationsRead, timeAgo, type AppNotification } from '@/api/account';
import { remoteStores } from '@/api/remoteCatalog';
import { EmptyState } from '@/components/EmptyState';
import { colors, fonts, radii, spacing, typography } from '@/theme';

const ICONS: Record<string, typeof Bell> = {
  order_new: Package,
  order_shipped: Truck,
  product_new: Sparkles,
  store_verified: BadgeCheck,
  store_rejected: TriangleAlert,
  ad_active: Megaphone,
  ad_rejected: TriangleAlert,
  order_paid: Package,
  payout_paid: Wallet,
  payout_failed: TriangleAlert,
  relay_down: TriangleAlert,
  relay_up: BadgeCheck,
  payouts_stuck: Wallet,
  report_new: Flag,
  report_resolved: BadgeCheck,
  store_suspended: TriangleAlert,
  account_suspended: TriangleAlert,
  announcement: Megaphone,
  admin_message: ShieldCheck,
  admin_warning: TriangleAlert,
};

/**
 * Notifications du compte : commandes (vendeur et client), nouveautés des boutiques suivies.
 * Affichée dans l'écran Notifications et dans l'onglet « Activité » de Commandes.
 */
export function NotificationsList({ bottomInset = 32 }: { bottomInset?: number }) {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await fetchNotifications();
      setItems(list);
      // Ouvrir l'écran les marque comme lues (le point reste affiché pendant cette visite).
      markNotificationsRead(list.filter((n) => !n.read).map((n) => n.id)).catch(() => {});
    } catch {
      setItems((i) => i ?? []);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const open = (n: AppNotification) => {
    // Décision de la modération : le vendeur retrouve le détail dans « Vérification ».
    if (n.kind === 'store_verified' || n.kind === 'store_rejected' || n.kind === 'store_suspended') router.push('/verification');
    // Décision sur une annonce : le vendeur retrouve le détail dans « Publicité et visibilité ».
    else if (n.kind === 'ad_active' || n.kind === 'ad_rejected') router.push('/ads');
    // Retrait envoyé ou échoué : le détail est dans le portefeuille.
    else if (n.kind === 'payout_paid' || n.kind === 'payout_failed') router.push('/wallet');
    // Nouveau signalement : l'équipe le traite dans Modération > Signalements.
    else if (n.kind === 'report_new') router.push({ pathname: '/moderation', params: { tab: 'reports' } });
    else if (n.orderId) router.push({ pathname: '/order/[id]', params: { id: n.orderId } });
    else if (n.productId) router.push({ pathname: '/product/[id]', params: { id: n.productId } });
    else if (n.storeId) {
      const slug = remoteStores().find((s) => s.remoteId === n.storeId)?.id;
      if (slug) router.push({ pathname: '/store/[id]', params: { id: slug } });
    }
  };

  return (
    <View style={styles.screen}>
      {items == null ? (
        <ActivityIndicator color={colors.caramel} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingTop: 4, paddingBottom: bottomInset, gap: 10 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
              tintColor={colors.caramel}
              colors={[colors.caramel]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon={Bell}
              title="Aucune activité pour l’instant"
              message="Le suivi de vos commandes et les nouveautés des boutiques que vous suivez apparaîtront ici."
              actionLabel="Découvrir les boutiques"
              onAction={() => router.navigate({ pathname: '/categories', params: { view: 'stores' } })}
            />
          }
          renderItem={({ item }) => {
            const Icon = ICONS[item.kind] ?? Bell;
            return (
              <Pressable onPress={() => open(item)} style={({ pressed }) => [styles.item, !item.read && styles.unread, pressed && { opacity: 0.8 }]}>
                <View style={styles.icon}>
                  <Icon size={18} color={colors.cognac} strokeWidth={1.7} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.body}>{item.body}</Text>
                  <Text style={typography.caption}>{timeAgo(item.createdAt)}</Text>
                </View>
                {!item.read && <View style={styles.dot} />}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  item: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  unread: { borderColor: colors.champagne, backgroundColor: colors.tintSoft },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  body: { ...typography.caption, fontSize: 13.5, color: colors.textSoft, lineHeight: 19 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.caramel, marginTop: 6 },
});
