import { Check, X } from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChoiceChip } from '@/design';
import { applyFilters, EMPTY_FILTERS, SORT_LABELS, sortsFor, type ExploreFilters, type FilterOptions } from '@/explore/filters';
import { colors, fonts, radii, spacing } from '@/theme';
import type { Product } from '@/types';
import { formatFCFA } from '@/utils/format';
import { haptics } from '@/utils/haptics';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>{title}</Text>
      {children}
    </View>
  );
}

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const digits = (t: string) => {
  const n = parseInt(t.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : undefined;
};

/**
 * Filtres et tri d'un univers : feuille du bas sur téléphone, panneau latéral sur grand écran.
 * Les choix s'appliquent avec « Afficher N articles » (nombre réel, mis à jour en direct).
 */
export function FilterSheet({
  visible,
  onClose,
  value,
  onApply,
  options,
  products,
  query,
  accent,
}: {
  visible: boolean;
  onClose: () => void;
  value: ExploreFilters;
  onApply: (f: ExploreFilters) => void;
  options: FilterOptions;
  products: Product[];
  query: string;
  accent: string;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const side = width >= 768;
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (visible) setDraft(value);
  }, [visible, value]);
  const count = useMemo(() => applyFilters(products, draft, query).length, [products, draft, query]);
  const set = (patch: Partial<ExploreFilters>) => {
    haptics.selection();
    setDraft((d) => ({ ...d, ...patch }));
  };

  const body = (
    <>
      <Block title="Trier par">
        <View style={styles.wrap}>
          {sortsFor(options).map((s) => (
            <ChoiceChip key={s} label={SORT_LABELS[s]} selected={draft.sort === s} onPress={() => set({ sort: s })} />
          ))}
        </View>
      </Block>

      {options.subcategories.length > 1 ? (
        <Block title="Sous-catégorie">
          <View style={styles.wrap}>
            {options.subcategories.map((s) => (
              <ChoiceChip key={s.id} label={s.name} detail={`${s.count}`} selected={draft.subcategory === s.id} onPress={() => set({ subcategory: draft.subcategory === s.id ? undefined : s.id })} />
            ))}
          </View>
        </Block>
      ) : null}

      {options.price ? (
        <Block title="Prix (FCFA)">
          <View style={styles.priceRow}>
            <TextInput
              value={draft.priceMin != null ? String(draft.priceMin) : ''}
              onChangeText={(t) => setDraft((d) => ({ ...d, priceMin: digits(t) }))}
              placeholder={`Min. ${formatFCFA(options.price.min).replace(' FCFA', '')}`}
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              style={styles.input}
              accessibilityLabel="Prix minimum"
            />
            <Text style={styles.dash}>–</Text>
            <TextInput
              value={draft.priceMax != null ? String(draft.priceMax) : ''}
              onChangeText={(t) => setDraft((d) => ({ ...d, priceMax: digits(t) }))}
              placeholder={`Max. ${formatFCFA(options.price.max).replace(' FCFA', '')}`}
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              style={styles.input}
              accessibilityLabel="Prix maximum"
            />
          </View>
        </Block>
      ) : null}

      {options.hasPromos || options.hasStockOut ? (
        <Block title="Disponibilité et promotions">
          {options.hasStockOut ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Seulement les articles disponibles</Text>
              <Switch value={draft.inStock} onValueChange={(v) => set({ inStock: v })} trackColor={{ true: accent, false: colors.border }} accessibilityLabel="Seulement les articles disponibles" />
            </View>
          ) : null}
          {options.hasPromos ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Seulement les articles en réduction</Text>
              <Switch value={draft.promo} onValueChange={(v) => set({ promo: v })} trackColor={{ true: accent, false: colors.border }} accessibilityLabel="Seulement les articles en réduction" />
            </View>
          ) : null}
        </Block>
      ) : null}

      {options.stores.length > 1 ? (
        <Block title="Boutique">
          <View style={styles.wrap}>
            {options.stores.map((s) => (
              <ChoiceChip key={s.id} label={s.name} selected={draft.stores.includes(s.id)} onPress={() => set({ stores: toggle(draft.stores, s.id) })} />
            ))}
          </View>
        </Block>
      ) : null}

      {options.cities.length > 1 ? (
        <Block title="Expédié depuis">
          <View style={styles.wrap}>
            {options.cities.map((c) => (
              <ChoiceChip key={c} label={c} selected={draft.cities.includes(c)} onPress={() => set({ cities: toggle(draft.cities, c) })} />
            ))}
          </View>
        </Block>
      ) : null}

      {options.sizes.length ? (
        <Block title="Taille">
          <View style={styles.wrap}>
            {options.sizes.map((c) => (
              <ChoiceChip key={c} label={c} selected={draft.sizes.includes(c)} onPress={() => set({ sizes: toggle(draft.sizes, c) })} />
            ))}
          </View>
        </Block>
      ) : null}

      {options.colors.length ? (
        <Block title="Couleur">
          <View style={styles.wrap}>
            {options.colors.map((c) => (
              <ChoiceChip key={c} label={c} selected={draft.colors.includes(c)} onPress={() => set({ colors: toggle(draft.colors, c) })} />
            ))}
          </View>
        </Block>
      ) : null}

      {options.hasRatings ? (
        <Block title="Évaluations">
          <View style={styles.wrap}>
            {[4, 3].map((r) => (
              <ChoiceChip key={r} label={`${r} ★ et plus`} selected={draft.minRating === r} onPress={() => set({ minRating: draft.minRating === r ? undefined : r })} />
            ))}
          </View>
        </Block>
      ) : null}
    </>
  );

  const footer = (
    <View style={styles.footer}>
      <Pressable onPress={() => setDraft({ ...EMPTY_FILTERS, sort: draft.sort })} accessibilityRole="button" style={styles.clear}>
        <Text style={styles.clearText}>Tout effacer</Text>
      </Pressable>
      <Pressable
        onPress={() => {
          haptics.success();
          onApply(draft);
          onClose();
        }}
        accessibilityRole="button"
        style={({ pressed }) => [styles.apply, pressed && { opacity: 0.85 }]}
      >
        <Check size={17} strokeWidth={2.4} color={colors.white} />
        <Text style={styles.applyText}>{count === 0 ? 'Aucun article' : `Afficher ${count} article${count > 1 ? 's' : ''}`}</Text>
      </Pressable>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType={side ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={[styles.root, side && styles.rootSide]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer les filtres" />
        <View style={[side ? styles.panel : styles.sheet, { paddingBottom: Math.max(insets.bottom, 14) }, side && { paddingTop: insets.top + 12 }]} accessibilityViewIsModal>
          {!side ? <View style={styles.grabber} /> : null}
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header">
              Filtres et tri
            </Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer" style={styles.close}>
              <X size={18} strokeWidth={2} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {body}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  rootSide: { flexDirection: 'row', justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(16,10,6,0.38)' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: colors.background },
  panel: { width: 420, height: '100%', backgroundColor: colors.background, borderTopLeftRadius: 28, borderBottomLeftRadius: 28 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginTop: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.screen + 4, paddingTop: 14, paddingBottom: 6 },
  title: { fontFamily: fonts.serif, fontSize: 22, color: colors.text },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backgroundAlt },
  body: { paddingHorizontal: spacing.screen + 4, paddingBottom: 12, gap: 22, paddingTop: 10 },
  block: { gap: 12 },
  blockTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, height: 46, paddingHorizontal: 14, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  dash: { fontFamily: fonts.medium, fontSize: 16, color: colors.textSecondary },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  switchLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 14.5, color: colors.text },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.screen + 4, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  clear: { height: 50, paddingHorizontal: 12, justifyContent: 'center' },
  clearText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text, textDecorationLine: 'underline' },
  apply: { flex: 1, height: 50, borderRadius: radii.pill, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.buttonPrimary },
  applyText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
});
