import { router, useFocusEffect, type Href } from 'expo-router';
import { BellRing, ChevronRight, Flag, Megaphone, ShieldCheck, Store, Users, type LucideIcon, Banknote } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fetchAdminStats, type AdminStats } from '@/api/admin';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, fonts, radii, spacing } from '@/theme';

/**
 * Espace Administrateur (équipe BoutiQ) : chiffres clés et accès à la modération des boutiques,
 * aux signalements, aux utilisateurs, aux notifications push et aux annonces.
 */
export default function AdminHome() {
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setStats(await fetchAdminStats());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const n = (v?: number) => (stats ? String(v ?? 0) : '…');

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Administration" />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: insets.bottom + 32, gap: 18 }}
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
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.grid}>
          <Stat label="Comptes" value={n(stats?.users)} detail={stats ? `+${stats.usersWeek} cette semaine` : undefined} />
          <Stat label="Boutiques" value={n(stats?.stores)} detail={stats?.storesPending ? `${stats.storesPending} à vérifier` : undefined} alert={!!stats?.storesPending} />
          <Stat label="Commandes" value={n(stats?.orders)} detail={stats ? `+${stats.ordersWeek} cette semaine` : undefined} />
          <Stat label="Signalements" value={n(stats?.reportsOpen)} detail="ouverts" alert={!!stats?.reportsOpen} />
          <Stat label="Non confirmés" value={n(stats?.unconfirmed)} detail="e-mail en attente" />
          <Stat label="Téléphones" value={n(stats?.pushDevices)} detail="reçoivent les push" />
        </View>

        <View style={styles.menu}>
          <Row icon={Store} label="Boutiques" detail="Vérifier, approuver, refuser, suspendues" count={stats?.storesPending} onPress={() => router.push('/moderation')} />
          <Row icon={Flag} label="Signalements" detail="Boutiques, produits, messages signalés" count={stats?.reportsOpen} onPress={() => router.push({ pathname: '/moderation', params: { tab: 'reports' } })} />
          <Row icon={Banknote} label="Paiements" detail="Litiges, remboursements, retraits à vérifier" onPress={() => router.push('/admin/payments' as Href)} />
          <Row icon={Users} label="Utilisateurs" detail="Liste, message, avertissement, bannissement" onPress={() => router.push('/admin/users' as Href)} />
          <Row icon={BellRing} label="Notifications push" detail="Envoyer à tous ou à un groupe, modèles prêts" onPress={() => router.push('/admin/push' as Href)} />
          <Row icon={Megaphone} label="Annonces et fil d’accueil" detail="Publicités des vendeurs à valider" onPress={() => router.push('/moderation-ads' as Href)} last />
        </View>

        <View style={styles.note}>
          <ShieldCheck size={16} color={colors.cognac} strokeWidth={1.8} />
          <Text style={styles.noteText}>Visible seulement par l’équipe BoutiQ. Chaque action est enregistrée.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, detail, alert }: { label: string; value: string; detail?: string; alert?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, alert && { color: colors.cognac }]}>{value}</Text>
      {detail ? (
        <Text style={[styles.statDetail, alert && { color: colors.cognac, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

function Row({ icon: Icon, label, detail, count, onPress, last }: { icon: LucideIcon; label: string; detail: string; count?: number; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={count ? `${label}, ${count}` : label}>
      <View style={styles.rowIcon}>
        <Icon size={20} color={colors.cognac} strokeWidth={1.8} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowDetail} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      {count ? (
        <View style={styles.count}>
          <Text style={styles.countText}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
      <ChevronRight size={18} color={colors.textSecondary} strokeWidth={1.8} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  error: { padding: 12, borderRadius: radii.md, backgroundColor: colors.tint, fontFamily: fonts.medium, fontSize: 13.5, color: colors.chocolate, lineHeight: 19 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, flexBasis: '40%', minWidth: 140, padding: 12, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 2 },
  statLabel: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.textSecondary },
  statValue: { fontFamily: fonts.bold, fontSize: 24, color: colors.text },
  statDetail: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.textSecondary },
  menu: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint },
  rowLabel: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
  rowDetail: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
  count: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.cognac, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  noteText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
});
