import { router, useFocusEffect } from 'expo-router';
import { Ban, Store, UserRound } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMessages } from '@/api/messages';
import { blockedStoreSlug, unblock, useBlocks, type BlockedEntry } from '@/api/safety';
import { EmptyState } from '@/components/EmptyState';
import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, fonts, radii, spacing } from '@/theme';
import { haptics } from '@/utils/haptics';

/** Paramètres > Comptes bloqués : la liste des boutiques et clients bloqués, avec « Débloquer ». */
export default function BlockedScreen() {
  const insets = useSafeAreaInsets();
  const remote = useBlocks((s) => s.remote);
  const local = useBlocks((s) => s.local);
  const refresh = useBlocks((s) => s.refresh);
  const items = useMemo(() => [...remote, ...local], [remote, local]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => {});
    }, [refresh]),
  );

  const onUnblock = async (entry: BlockedEntry) => {
    if (busy) return;
    setBusy(entry.key);
    setError(null);
    try {
      await unblock(entry);
      haptics.success();
      // La conversation revient dans Messages.
      useMessages.getState().refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Comptes bloqués" />
      <FlatList
        data={items}
        keyExtractor={(b) => b.key}
        contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: insets.bottom + 32, gap: 10 }}
        ListHeaderComponent={
          <View style={{ gap: 10, marginBottom: 4 }}>
            <Text style={styles.intro}>
              Une boutique bloquée n’apparaît plus dans votre accueil ni vos recherches, et ne peut plus vous écrire. Un client bloqué ne peut plus vous écrire.
            </Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={<EmptyState icon={Ban} title="Aucun compte bloqué" message="Vous pouvez bloquer une boutique ou une personne depuis sa page ou depuis une conversation." />}
        renderItem={({ item }) => {
          const slug = item.kind === 'store' ? blockedStoreSlug(item) : undefined;
          const Icon = item.kind === 'store' ? Store : UserRound;
          return (
            <View style={styles.row}>
              <Pressable
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                disabled={!slug}
                onPress={() => slug && router.push({ pathname: '/store/[id]', params: { id: slug } })}
                accessibilityRole={slug ? 'link' : undefined}
              >
                <View style={styles.icon}>
                  <Icon size={18} color={colors.cognac} strokeWidth={1.8} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={styles.detail}>{item.kind === 'store' ? 'Boutique' : 'Client'}</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => onUnblock(item)}
                style={({ pressed }) => [styles.unblock, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={`Débloquer ${item.label}`}
              >
                <Text style={styles.unblockText}>{busy === item.key ? '…' : 'Débloquer'}</Text>
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  intro: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  error: { padding: 12, borderRadius: radii.md, backgroundColor: colors.dangerBg, fontFamily: fonts.medium, fontSize: 13.5, color: colors.promo },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  detail: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  unblock: { height: 38, paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, justifyContent: 'center' },
  unblockText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
});
