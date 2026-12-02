import { router, useFocusEffect } from 'expo-router';
import { Ban, Bell, MessageSquareText, Search, ShieldCheck, Store, TriangleAlert, Undo2, Users, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeAgo } from '@/api/account';
import { adminUserAction, fetchAdminUsers, fetchUserHistory, type AdminUser, type UserAction, type UserFilter, type UserHistoryItem } from '@/api/admin';
import { EmptyState } from '@/components/EmptyState';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { FormField } from '@/components/seller/FormField';
import { SheetAction, StoreSheet } from '@/components/storefront/StoreSheet';
import { colors, fonts, radii, spacing } from '@/theme';
import { haptics } from '@/utils/haptics';

const FILTERS: { id: UserFilter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'sellers', label: 'Vendeurs' },
  { id: 'unconfirmed', label: 'Non confirmés' },
  { id: 'warned', label: 'Avertis' },
  { id: 'banned', label: 'Bannis' },
];

const ACTION_LABEL: Record<string, string> = {
  message_user: 'Message envoyé',
  warn_user: 'Avertissement',
  ban_user: 'Banni',
  unban_user: 'Bannissement levé',
  suspend_user: 'Suspendu (signalement)',
  unsuspend_user: 'Suspension levée',
};

const PROVIDER_LABEL: Record<string, string> = { email: 'E-mail', google: 'Google', apple: 'Apple', phone: 'Téléphone' };

/** Utilisateurs : recherche, filtres et fiche (message, avertissement, bannissement). */
export default function AdminUsers() {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (q: string, f: UserFilter) => {
    try {
      setUsers(await fetchAdminUsers(q, f));
      setError(null);
    } catch (e) {
      setUsers([]);
      setError((e as Error).message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(search, filter);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, filter]),
  );

  // Recherche : on attend que la saisie se calme.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => load(search, filter), 350);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const changed = async () => {
    await load(search, filter);
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Utilisateurs" />
      <View style={styles.searchBox}>
        <Search size={18} color={colors.textSecondary} strokeWidth={1.8} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Nom, e-mail, téléphone, boutique…"
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Rechercher un utilisateur"
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Effacer">
            <X size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={{ flexGrow: 0 }}>
        {FILTERS.map((f) => {
          const active = f.id === filter;
          return (
            <Pressable
              key={f.id}
              onPress={() => {
                setUsers(null);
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
      </ScrollView>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {users == null ? (
        <ActivityIndicator color={colors.caramel} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: insets.bottom + 32, gap: 10 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load(search, filter);
                setRefreshing(false);
              }}
              tintColor={colors.caramel}
              colors={[colors.caramel]}
            />
          }
          ListEmptyComponent={error ? undefined : <EmptyState icon={Users} title="Aucun utilisateur" message={search ? 'Aucun compte ne correspond à cette recherche.' : undefined} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => setSelected(item)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials(item)}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name || item.email || 'Sans nom'}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {[item.email && item.name ? item.email : null, item.store?.name ? `Boutique ${item.store.name}` : null].filter(Boolean).join(' · ') ||
                    `Inscrit ${timeAgo(item.createdAt).toLowerCase()}`}
                </Text>
                <View style={styles.badges}>
                  {item.isAdmin ? <Badge label="Équipe" tone="gold" /> : null}
                  {item.banned ? <Badge label="Banni" tone="red" /> : item.suspended ? <Badge label="Suspendu" tone="red" /> : null}
                  {!item.confirmed ? <Badge label="Non confirmé" tone="grey" /> : null}
                  {item.warnings ? <Badge label={`${item.warnings} avertissement${item.warnings > 1 ? 's' : ''}`} tone="orange" /> : null}
                </View>
              </View>
            </Pressable>
          )}
        />
      )}

      <UserSheet user={selected} onClose={() => setSelected(null)} onChanged={changed} />
    </View>
  );
}

function initials(u: AdminUser) {
  const src = u.name || u.email || '?';
  return src
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join('');
}

function Badge({ label, tone }: { label: string; tone: 'gold' | 'red' | 'grey' | 'orange' }) {
  const bg = { gold: '#F6E7C8', red: '#F9DEDC', grey: colors.backgroundAlt, orange: '#FCE8D6' }[tone];
  const fg = { gold: '#7A4E12', red: '#B3261E', grey: colors.textSecondary, orange: '#9A4A0B' }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** Fiche d'un compte : informations, historique et actions. */
function UserSheet({ user, onClose, onChanged }: { user: AdminUser | null; onClose: () => void; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<UserAction | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [history, setHistory] = useState<UserHistoryItem[] | null>(null);

  useEffect(() => {
    setMode(null);
    setTitle('');
    setText('');
    setError(null);
    setDone(null);
    setHistory(null);
    if (user) fetchUserHistory(user.id).then(setHistory, () => setHistory([]));
  }, [user]);

  if (!user) return null;

  const run = async (action: UserAction) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await adminUserAction(user.id, action, text, title);
      haptics.success();
      setDone(
        action === 'message'
          ? 'Message envoyé : il apparaît dans ses notifications et sur son téléphone.'
          : action === 'warn'
            ? 'Avertissement envoyé.'
            : action === 'ban'
              ? 'Compte banni : il ne peut plus se connecter ni écrire.'
              : 'Bannissement levé : le compte est de nouveau actif.',
      );
      setMode(null);
      setText('');
      setTitle('');
      fetchUserHistory(user.id).then(setHistory, () => {});
      await onChanged();
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Formulaire d'une action (message, avertissement, bannissement).
  if (mode && mode !== 'unban') {
    const cfg = {
      message: { title: 'Envoyer un message', label: 'Message', placeholder: 'Ex. Bonjour, votre boutique a bien été vérifiée…', min: 2, button: 'Envoyer le message' },
      warn: { title: 'Envoyer un avertissement', label: 'Motif (il le lira)', placeholder: 'Ex. Vos photos ne respectent pas les règles de BoutiQ.', min: 5, button: 'Envoyer l’avertissement' },
      ban: { title: 'Bannir ce compte', label: 'Motif du bannissement', placeholder: 'Ex. Arnaques répétées signalées par plusieurs clients.', min: 5, button: 'Bannir le compte' },
    }[mode];
    return (
      <StoreSheet
        visible
        title={cfg.title}
        subtitle={user.name || user.email}
        onClose={() => setMode(null)}
        footer={
          <PrimaryButton
            label={busy ? 'Un instant…' : cfg.button}
            onPress={() => run(mode)}
            disabled={busy || text.trim().length < cfg.min}
            style={{ height: 54 }}
          />
        }
      >
        {mode === 'message' ? <FormField label="Titre (facultatif)" value={title} onChangeText={(t) => setTitle(t.slice(0, 80))} placeholder="Message de l’équipe BoutiQ" optional /> : null}
        <FormField label={cfg.label} value={text} onChangeText={(t) => setText(t.slice(0, 500))} placeholder={cfg.placeholder} multiline autoFocus />
        {mode === 'ban' ? (
          <Text style={styles.sheetNote}>Le compte ne pourra plus se connecter ni écrire de messages. Vous pourrez lever le bannissement à tout moment.</Text>
        ) : null}
        {mode === 'warn' && user.warnings >= 1 ? (
          <Text style={styles.sheetNote}>
            Déjà {user.warnings} avertissement{user.warnings > 1 ? 's' : ''}. À partir du 2ᵉ, le message rappelle qu’un nouveau manquement peut entraîner la fermeture du compte.
          </Text>
        ) : null}
        {error ? <Text style={styles.sheetError}>{error}</Text> : null}
      </StoreSheet>
    );
  }

  const facts: [string, string][] = [
    ['E-mail', user.email ?? '—'],
    ['Téléphone', user.phone ?? '—'],
    ['Ville', user.city ?? '—'],
    ['Connexion', user.providers.map((p) => PROVIDER_LABEL[p] ?? p).join(', ') || '—'],
    ['Inscrit', timeAgo(user.createdAt)],
    ['Dernière visite', user.lastSignInAt ? timeAgo(user.lastSignInAt) : '—'],
    ['Commandes passées', String(user.orders)],
    ['Notifications push', user.pushEnabled ? 'Activées' : 'Non'],
  ];

  return (
    <StoreSheet visible title={user.name || user.email || 'Utilisateur'} subtitle={user.store ? `Boutique « ${user.store.name} »` : 'Client'} onClose={onClose}>
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 12 }}>
        {done ? <Text style={styles.sheetDone}>{done}</Text> : null}
        {error ? <Text style={styles.sheetError}>{error}</Text> : null}
        <View style={styles.facts}>
          {facts.map(([k, v]) => (
            <View key={k} style={styles.fact}>
              <Text style={styles.factLabel}>{k}</Text>
              <Text style={styles.factValue} numberOfLines={2}>
                {v}
              </Text>
            </View>
          ))}
        </View>

        <SheetAction icon={<MessageSquareText size={18} color={colors.cognac} strokeWidth={1.8} />} label="Envoyer un message" onPress={() => setMode('message')} />
        {user.store ? (
          <SheetAction
            icon={<Store size={18} color={colors.cognac} strokeWidth={1.8} />}
            label="Voir sa boutique"
            onPress={() => {
              onClose();
              router.push({ pathname: '/store/[id]', params: { id: user.store!.slug } });
            }}
          />
        ) : null}
        {!user.isAdmin ? (
          <>
            <SheetAction icon={<TriangleAlert size={18} color="#9A4A0B" strokeWidth={1.8} />} label="Envoyer un avertissement" onPress={() => setMode('warn')} />
            {user.banned || user.suspended ? (
              <SheetAction icon={<Undo2 size={18} color={colors.success} strokeWidth={1.8} />} label={busy ? 'Un instant…' : 'Lever le bannissement'} onPress={() => run('unban')} />
            ) : (
              <SheetAction icon={<Ban size={18} color={colors.white} strokeWidth={2} />} tint="#B3261E" label="Bannir ce compte" onPress={() => setMode('ban')} />
            )}
          </>
        ) : (
          <View style={styles.teamNote}>
            <ShieldCheck size={16} color={colors.cognac} strokeWidth={1.8} />
            <Text style={styles.noteText}>Compte de l’équipe BoutiQ : pas de sanction possible.</Text>
          </View>
        )}

        <Text style={styles.histTitle}>Historique</Text>
        {history == null ? (
          <ActivityIndicator color={colors.caramel} />
        ) : history.length === 0 ? (
          <Text style={styles.noteText}>Aucune action pour l’instant.</Text>
        ) : (
          history.map((h, i) => (
            <View key={`${h.at}-${i}`} style={styles.hist}>
              <Bell size={14} color={colors.textSecondary} strokeWidth={1.8} />
              <View style={{ flex: 1 }}>
                <Text style={styles.histLabel}>
                  {ACTION_LABEL[h.action] ?? h.action} · {timeAgo(h.at)}
                </Text>
                {h.reason ? (
                  <Text style={styles.histReason} numberOfLines={3}>
                    {h.reason}
                  </Text>
                ) : null}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </StoreSheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    marginHorizontal: spacing.screen,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, height: '100%', fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  filters: { gap: 8, paddingHorizontal: spacing.screen, paddingBottom: 12 },
  filter: { paddingHorizontal: 14, height: 36, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  filterActive: { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary },
  filterText: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
  error: { marginHorizontal: spacing.screen, marginBottom: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.tint, fontFamily: fonts.medium, fontSize: 13.5, color: colors.chocolate, lineHeight: 19 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 15, color: colors.chocolate },
  name: { fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
  meta: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radii.pill },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11.5 },
  facts: { gap: 8, padding: 12, borderRadius: radii.md, backgroundColor: colors.background },
  fact: { flexDirection: 'row', gap: 10 },
  factLabel: { width: 128, fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  factValue: { flex: 1, fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  sheetNote: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  sheetError: { padding: 10, borderRadius: radii.md, backgroundColor: '#F9DEDC', fontFamily: fonts.medium, fontSize: 13, color: '#B3261E' },
  sheetDone: { padding: 10, borderRadius: radii.md, backgroundColor: '#E3F2E5', fontFamily: fonts.medium, fontSize: 13, color: colors.success },
  teamNote: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noteText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  histTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginTop: 4 },
  hist: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  histLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  histReason: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary, lineHeight: 17 },
});
