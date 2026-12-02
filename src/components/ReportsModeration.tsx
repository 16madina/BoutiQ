import { router, useFocusEffect } from 'expo-router';
import { Ban, Check, CheckCircle2, EyeOff, Flag, History, MessageSquareWarning, MessagesSquare, Package, RotateCcw, Store, UserX, X, type LucideIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeAgo } from '@/api/account';
import {
  fetchReports,
  moderate,
  reopenReport,
  resolveReport,
  type ModerationActionKind,
  type ModerationReport,
  type ReportStatus,
} from '@/api/moderation';
import { reasonLabel } from '@/api/safety';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { FormField } from '@/components/seller/FormField';
import { SheetAction, StoreSheet } from '@/components/storefront/StoreSheet';
import { colors, fonts, radii, spacing } from '@/theme';
import { haptics } from '@/utils/haptics';

const FILTERS: { id: ReportStatus; label: string }[] = [
  { id: 'open', label: 'À traiter' },
  { id: 'resolved', label: 'Traités' },
];

const TARGET: Record<ModerationReport['target'], string> = {
  store: 'Boutique',
  product: 'Produit',
  conversation: 'Conversation',
  message: 'Message',
};

/** Sanctions : libellé du bouton, titre de la confirmation, ligne d'historique. */
const SANCTIONS: Record<ModerationActionKind, { button: string; title: string; done: string; needsReason: boolean; icon: LucideIcon; danger?: boolean; help: string }> = {
  hide_message: { button: 'Masquer le message', title: 'Masquer ce message ?', done: 'Message masqué', needsReason: false, icon: EyeOff, danger: true, help: 'Les deux personnes verront « Message supprimé par la modération ». Le texte reste lisible ici.' },
  restore_message: { button: 'Rétablir le message', title: 'Rétablir ce message ?', done: 'Message rétabli', needsReason: false, icon: RotateCcw, help: 'Le texte d’origine réapparaît dans la conversation.' },
  suspend_store: { button: 'Suspendre la boutique', title: 'Suspendre la boutique ?', done: 'Boutique suspendue', needsReason: true, icon: Ban, danger: true, help: 'La boutique et ses produits disparaissent de BoutiQ. Le vendeur reçoit le motif.' },
  restore_store: { button: 'Rétablir la boutique', title: 'Rétablir la boutique ?', done: 'Boutique rétablie', needsReason: false, icon: RotateCcw, help: 'La boutique redevient visible et vérifiée.' },
  suspend_user: { button: 'Suspendre le compte', title: 'Suspendre ce compte ?', done: 'Compte suspendu', needsReason: true, icon: UserX, danger: true, help: 'La personne ne pourra plus écrire de messages ni ouvrir de conversation. Elle reçoit le motif.' },
  unsuspend_user: { button: 'Réactiver le compte', title: 'Réactiver ce compte ?', done: 'Compte réactivé', needsReason: false, icon: RotateCcw, help: 'La personne pourra de nouveau écrire.' },
};

/**
 * Signalements envoyés depuis l'app (boutique, produit, conversation).
 * Engagement affiché dans les conditions d'utilisation : chaque signalement est examiné sous 24 h.
 */
export function ReportsModeration({ header }: { header: React.ReactElement }) {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<ReportStatus>('open');
  const [reports, setReports] = useState<ModerationReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [resolving, setResolving] = useState<ModerationReport | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sanction, setSanction] = useState<{ report: ModerationReport; action: ModerationActionKind } | null>(null);
  const [sanctionReason, setSanctionReason] = useState('');
  const [sanctionError, setSanctionError] = useState<string | null>(null);

  const load = useCallback(async (status: ReportStatus) => {
    try {
      setReports(await fetchReports(status));
      setError(null);
    } catch (e) {
      setReports([]);
      setError((e as Error).message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(filter);
    }, [load, filter]),
  );

  const resolve = async () => {
    if (!resolving || busy) return;
    setBusy(true);
    try {
      await resolveReport(resolving.id, note);
      haptics.success();
      setResolving(null);
      setNote('');
      await load(filter);
    } catch (e) {
      haptics.medium();
      setResolving(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const applySanction = async () => {
    if (!sanction || busy) return;
    setBusy(true);
    setSanctionError(null);
    try {
      await moderate(sanction.report.id, sanction.action, sanctionReason);
      haptics.success();
      setSanction(null);
      await load(filter);
    } catch (e) {
      haptics.medium();
      setSanctionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const askSanction = (report: ModerationReport, action: ModerationActionKind) => {
    setSanctionReason('');
    setSanctionError(null);
    setSanction({ report, action });
  };

  const reopen = async (report: ModerationReport) => {
    try {
      await reopenReport(report.id);
      await load(filter);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <FlatList
        data={reports ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: insets.bottom + 32, gap: 12 }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginHorizontal: -spacing.screen }}>
            {header}
            <View style={styles.filters}>
              {FILTERS.map((f) => {
                const active = f.id === filter;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => {
                      setReports(null);
                      setFilter(f.id);
                    }}
                    style={[styles.filter, active && styles.filterActive]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.filterText, active && { color: colors.white }]}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {reports == null ? <ActivityIndicator color={colors.caramel} style={{ marginTop: 30 }} /> : null}
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load(filter);
              setRefreshing(false);
            }}
            tintColor={colors.caramel}
            colors={[colors.caramel]}
          />
        }
        ListEmptyComponent={
          reports == null || error ? undefined : (
            <EmptyState
              icon={Flag}
              title={filter === 'open' ? 'Aucun signalement à traiter' : 'Aucun signalement traité'}
              message={filter === 'open' ? 'Les signalements envoyés depuis l’app apparaîtront ici. À traiter sous 24 heures.' : undefined}
            />
          )
        }
        renderItem={({ item }) => (
          <View style={styles.card} testID="report-card">
            <View style={styles.head}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.reason}>{reasonLabel(item.reason)}</Text>
                <Text style={styles.meta} numberOfLines={2}>
                  {TARGET[item.target]}
                  {item.targetLabel ? ` · ${item.targetLabel}` : ''}
                </Text>
              </View>
              <Text style={styles.meta}>{timeAgo(item.createdAt)}</Text>
            </View>

            {item.comment ? <Text style={styles.comment}>« {item.comment} »</Text> : null}

            <View style={styles.facts}>
              <Fact label="Signalé par" value={item.reporterName} />
              {item.reportedName ? <Fact label="Compte visé" value={item.reportedName} /> : null}
              {item.storeName && item.target !== 'store' ? <Fact label="Boutique" value={item.storeName} /> : null}
              {item.status === 'resolved' ? <Fact label="Traité" value={`${item.handledAt ? timeAgo(item.handledAt) : ''}${item.resolutionNote ? ` · ${item.resolutionNote}` : ''}`} /> : null}
            </View>

            {item.message ? (
              <View style={styles.flagged} testID="reported-message">
                <View style={styles.contextHead}>
                  <MessageSquareWarning size={15} color={colors.promo} strokeWidth={2} />
                  <Text style={styles.flaggedTitle}>Message signalé{item.message.from ? ` · ${item.message.from}` : ''}</Text>
                  {item.message.hidden ? <Text style={styles.badge}>Masqué</Text> : null}
                </View>
                <Text style={styles.flaggedText}>{item.message.body}</Text>
              </View>
            ) : null}

            {item.context ? (
              <View style={styles.context}>
                <View style={styles.contextHead}>
                  <MessagesSquare size={14} color={colors.textSecondary} strokeWidth={1.9} />
                  <Text style={styles.contextTitle}>Derniers messages</Text>
                </View>
                {item.context
                  .split('\n')
                  .slice(-14)
                  .map((line, i) => {
                    const marked = line.startsWith('► ');
                    return (
                      <Text key={i} style={[styles.contextText, marked && styles.contextMarked]}>
                        {line}
                      </Text>
                    );
                  })}
              </View>
            ) : null}

            {/* Sanctions : chaque action est tracée (qui, quand, motif). */}
            <View style={styles.sanctions}>
              {item.message ? (
                <SanctionButton kind={item.message.hidden ? 'restore_message' : 'hide_message'} onPress={(k) => askSanction(item, k)} />
              ) : null}
              {/* Pas de suspension de boutique quand c'est le client qui a écrit le message signalé. */}
              {item.storeSlug && item.message?.from !== 'Client' ? (
                <SanctionButton kind={item.storeSuspended ? 'restore_store' : 'suspend_store'} onPress={(k) => askSanction(item, k)} />
              ) : null}
              {item.reportedName ? (
                <SanctionButton kind={item.reportedSuspended ? 'unsuspend_user' : 'suspend_user'} onPress={(k) => askSanction(item, k)} />
              ) : null}
            </View>

            {item.actions.length ? (
              <View style={styles.history}>
                <View style={styles.contextHead}>
                  <History size={14} color={colors.textSecondary} strokeWidth={1.9} />
                  <Text style={styles.contextTitle}>Actions de la modération</Text>
                </View>
                {item.actions.map((a, i) => (
                  <Text key={i} style={styles.historyLine}>
                    <Text style={{ fontFamily: fonts.semibold }}>{SANCTIONS[a.action]?.done ?? a.action}</Text>
                    {` · ${a.by} · ${timeAgo(a.at)}`}
                    {a.reason ? ` · « ${a.reason} »` : ''}
                  </Text>
                ))}
              </View>
            ) : null}

            <View style={styles.links}>
              {item.storeSlug ? (
                <Pressable onPress={() => router.push({ pathname: '/store/[id]', params: { id: item.storeSlug! } })} style={styles.link} accessibilityRole="button">
                  <Store size={16} color={colors.cognac} strokeWidth={1.8} />
                  <Text style={styles.linkText}>Voir la boutique</Text>
                </Pressable>
              ) : null}
              {item.productId ? (
                <Pressable onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.productId! } })} style={styles.link} accessibilityRole="button">
                  <Package size={16} color={colors.cognac} strokeWidth={1.8} />
                  <Text style={styles.linkText}>Voir le produit</Text>
                </Pressable>
              ) : null}
            </View>

            {item.status === 'open' ? (
              <PrimaryButton
                label="Marquer comme traité"
                variant="caramel"
                icon={<Check size={17} color={colors.white} strokeWidth={2.2} />}
                onPress={() => {
                  setNote('');
                  setResolving(item);
                }}
                style={{ height: 48 }}
              />
            ) : (
              <View style={styles.resolvedRow}>
                <View style={styles.resolved}>
                  <CheckCircle2 size={16} color={colors.success} strokeWidth={2} />
                  <Text style={styles.resolvedText}>Traité</Text>
                </View>
                <Pressable onPress={() => reopen(item)} style={styles.reopen} accessibilityRole="button">
                  <RotateCcw size={14} color={colors.textSecondary} strokeWidth={1.9} />
                  <Text style={styles.reopenText}>Rouvrir</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      />

      <StoreSheet
        visible={!!sanction}
        title={sanction ? SANCTIONS[sanction.action].title : ''}
        subtitle={sanction ? SANCTIONS[sanction.action].help : undefined}
        onClose={() => setSanction(null)}
        footer={
          <View style={{ gap: 8 }}>
            {sanctionError ? <Text style={[styles.error, { marginHorizontal: 0 }]}>{sanctionError}</Text> : null}
            <PrimaryButton
              label={busy ? 'Un instant…' : 'Confirmer'}
              onPress={applySanction}
              disabled={busy || (!!sanction && SANCTIONS[sanction.action].needsReason && sanctionReason.trim().length < 3)}
              style={{ height: 54 }}
            />
          </View>
        }
      >
        <FormField
          label="Motif"
          optional={!!sanction && !SANCTIONS[sanction.action].needsReason}
          required={!!sanction && SANCTIONS[sanction.action].needsReason}
          value={sanctionReason}
          onChangeText={(t) => setSanctionReason(t.slice(0, 500))}
          placeholder="Ex. Demande de paiement par Mobile Money avant livraison."
          multiline
        />
      </StoreSheet>

      <StoreSheet
        visible={!!resolving}
        title="Marquer comme traité"
        subtitle="Pour une boutique ou un produit interdit, refusez la boutique dans l’onglet Boutiques avant de clore. La personne qui a signalé reçoit une notification « Signalement examiné »."
        onClose={() => setResolving(null)}
        footer={<PrimaryButton label={busy ? 'Un instant…' : 'Valider'} onPress={resolve} disabled={busy} style={{ height: 54 }} />}
      >
        <FormField
          label="Décision"
          optional
          value={note}
          onChangeText={(t) => setNote(t.slice(0, 500))}
          placeholder="Ex. Produit retiré, vendeur averti."
          multiline
        />
        <SheetAction icon={<X size={18} color={colors.cognac} strokeWidth={2} />} label="Annuler" onPress={() => setResolving(null)} />
      </StoreSheet>
    </>
  );
}

function SanctionButton({ kind, onPress }: { kind: ModerationActionKind; onPress: (kind: ModerationActionKind) => void }) {
  const s = SANCTIONS[kind];
  const Icon = s.icon;
  return (
    <Pressable
      onPress={() => onPress(kind)}
      style={({ pressed }) => [styles.sanction, s.danger && styles.sanctionDanger, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
    >
      <Icon size={15} color={s.danger ? colors.promo : colors.text} strokeWidth={1.9} />
      <Text style={[styles.sanctionText, s.danger && { color: colors.promo }]}>{s.button}</Text>
    </Pressable>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: spacing.screen },
  filter: { paddingHorizontal: 14, height: 38, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  filterActive: { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary },
  filterText: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
  error: { marginHorizontal: spacing.screen, padding: 12, borderRadius: radii.md, backgroundColor: colors.tint, fontFamily: fonts.medium, fontSize: 13.5, color: colors.chocolate, lineHeight: 19 },
  card: { padding: 16, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  reason: { fontFamily: fonts.bold, fontSize: 16.5, color: colors.text },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  comment: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textSoft },
  facts: { gap: 8, padding: 12, borderRadius: radii.md, backgroundColor: colors.background },
  fact: { flexDirection: 'row', gap: 10 },
  factLabel: { width: 104, fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  factValue: { flex: 1, fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  context: { gap: 6, padding: 12, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border },
  contextHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  contextTitle: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.3 },
  contextText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.text },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flagged: { gap: 6, padding: 12, borderRadius: radii.md, backgroundColor: colors.dangerBg, borderWidth: 1, borderColor: colors.promo },
  flaggedTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: colors.promo },
  flaggedText: { fontFamily: fonts.medium, fontSize: 14.5, lineHeight: 20, color: colors.text },
  badge: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.white, backgroundColor: colors.promo, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radii.pill, overflow: 'hidden' },
  contextMarked: { fontFamily: fonts.semibold, color: colors.promo, backgroundColor: colors.dangerBg },
  sanctions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sanction: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  sanctionDanger: { borderColor: colors.promo, backgroundColor: colors.dangerBg },
  sanctionText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  history: { gap: 5, paddingTop: 2 },
  historyLine: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.textSecondary },
  link: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, paddingHorizontal: 13, borderRadius: radii.pill, backgroundColor: colors.tint, borderWidth: 1, borderColor: colors.champagne },
  linkText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.chocolate },
  resolvedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resolved: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  resolvedText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.success },
  reopen: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 6 },
  reopenText: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
});
