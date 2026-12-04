import { router } from 'expo-router';
import {
  ChevronRight,
  Images,
  LayoutList,
  Megaphone,
  Palette,
  ShieldCheck,
  Star,
  TicketPercent,
  Trash2,
  Type,
  type LucideIcon,
} from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getCategory } from '@/api/catalog';
import { deleteStoreEverywhere, pushStoreChanges, type SyncError } from '@/api/sellerSync';
import { resolveOwnSettings } from '@/api/storefront';
import { ScreenHeader } from '@/components/ScreenHeader';
import { FormField, SelectField } from '@/components/seller/FormField';
import { StatusBadge } from '@/components/seller/StatusBadge';
import { SheetAction, StoreSheet } from '@/components/storefront/StoreSheet';
import { usePicker, usePickerResult } from '@/store/usePicker';
import { useSeller } from '@/store/useSeller';
import { TEMPLATES } from '@/storefront/templates';
import { colors, fonts, radii, spacing, typography } from '@/theme';
import type { CategoryId } from '@/types';

/** Rubrique de « Personnaliser ma boutique » ouverte par chaque ligne. */
type CustomizeTab = 'modele' | 'couleur' | 'identite' | 'collections' | 'vedettes';

function Row({ icon: Icon, title, detail, onPress, last }: { icon: LucideIcon; title: string; detail?: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <View style={styles.rowIcon}>
        <Icon size={18} color={colors.cognac} strokeWidth={1.8} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {detail ? (
          <Text style={styles.rowDetail} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

/**
 * Dashboard de la boutique (ouvert depuis « Ma boutique ») : tous les réglages au même endroit.
 * Apparence (ouvre la personnalisation à la bonne rubrique), offres et visibilité,
 * informations pratiques, vérification, suppression.
 */
export default function SellerDashboard() {
  const insets = useSafeAreaInsets();
  const store = useSeller((s) => s.store);
  const details = useSeller((s) => s.details);
  const productCount = useSeller((s) => s.products.length);
  const updateStore = useSeller((s) => s.updateStore);
  const updateDetails = useSeller((s) => s.updateDetails);
  const openPicker = usePicker((s) => s.open);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState(details?.whatsapp ?? '');
  const [notice, setNotice] = useState<string | null>(null);

  // Enregistré sur l'appareil tout de suite, puis envoyé en ligne.
  const pushInfo = () => {
    setNotice(null);
    pushStoreChanges().catch((e: SyncError) =>
      setNotice(e.kind === 'offline' ? 'Modification gardée sur ce téléphone. Elle partira en ligne au retour de la connexion.' : e.message),
    );
  };
  usePickerResult('category', (v) => {
    updateStore({ categoryId: v as CategoryId });
    pushInfo();
  });
  usePickerResult('city', (v) => {
    const [city, country] = v.split('|');
    updateStore({ city, country });
    pushInfo();
  });

  if (!store) return null;
  const settings = resolveOwnSettings(store, details);
  const customize = (tab: CustomizeTab) => router.push({ pathname: '/customize', params: { tab } });
  const photoCount = store.banners?.length ?? (store.banner ? 1 : 0);

  const saveWhatsapp = () => {
    const value = whatsapp.trim();
    if (value === (details?.whatsapp ?? '')) return;
    updateDetails({ whatsapp: value });
    setNotice(null);
    pushStoreChanges().catch((e: SyncError) =>
      setNotice(e.kind === 'offline' ? 'Numéro gardé sur ce téléphone. Il partira en ligne au retour de la connexion.' : e.message),
    );
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Dashboard" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingTop: 4, paddingBottom: insets.bottom + 32, gap: spacing.xl }} keyboardShouldPersistTaps="handled">
        {/* Apparence : chaque ligne ouvre la bonne rubrique, avec l'aperçu en direct */}
        <View style={{ gap: 10 }}>
          <Text style={typography.h3}>Apparence de la boutique</Text>
          <View style={styles.list}>
            <Row icon={Type} title="Nom, description et accroche" detail={store.name} onPress={() => customize('identite')} />
            <Row
              icon={Images}
              title="Logo et photos de la bannière"
              detail={`${store.logo ? 'Logo ajouté' : 'Pas de logo'} · ${photoCount} photo${photoCount > 1 ? 's' : ''}`}
              onPress={() => customize('identite')}
            />
            <Row icon={Palette} title="Modèle et couleur" detail={`Modèle ${TEMPLATES[settings.template].shortLabel}`} onPress={() => customize('modele')} />
            <Row
              icon={LayoutList}
              title="Collections"
              detail={store.collections.length ? store.collections.map((c) => c.name).join(', ') : 'Rangez vos produits par rayon'}
              onPress={() => customize('collections')}
            />
            <Row
              icon={Star}
              title="Produits vedettes"
              detail={settings.featuredProductIds.length ? `${settings.featuredProductIds.length} produit${settings.featuredProductIds.length > 1 ? 's' : ''} mis en avant` : productCount ? 'Choisissez vos coups de cœur' : 'Ajoutez d’abord un produit'}
              onPress={() => customize('vedettes')}
              last
            />
          </View>
        </View>

        {/* Offres */}
        <View style={{ gap: 10 }}>
          <Text style={typography.h3}>Offres et visibilité</Text>
          <View style={styles.list}>
            <Row icon={TicketPercent} title="Codes promo" detail="Offrez une réduction à vos clients" onPress={() => router.push('/promo-codes')} />
            <Row icon={Megaphone} title="Publicité et visibilité" detail="Mettez un produit ou votre boutique en avant sur l’accueil" onPress={() => router.push('/ads')} last />
          </View>
        </View>

        {/* Informations pratiques */}
        <View style={{ gap: spacing.lg }}>
          <Text style={typography.h3}>Informations pratiques</Text>
          <SelectField
            label="Catégorie principale"
            value={getCategory(store.categoryId)?.name}
            placeholder="Choisir"
            onPress={() => openPicker('category', store.categoryId)}
          />
          <SelectField label="Ville" value={`${store.city}, ${store.country}`} placeholder="Choisir" onPress={() => openPicker('city', store.city)} />
          <FormField
            label="Numéro WhatsApp des clients"
            hint="Le bouton « Contacter » de votre boutique ouvre ce numéro."
            value={whatsapp}
            onChangeText={setWhatsapp}
            onBlur={saveWhatsapp}
            keyboardType="phone-pad"
            placeholder="+225 07 00 00 00 00"
          />
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        </View>

        {/* Vérification */}
        <Pressable onPress={() => router.push('/verification')} style={[styles.card, styles.rowCard]}>
          <ShieldCheck size={22} color={colors.cognac} strokeWidth={1.7} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={typography.h3}>Vérification</Text>
            <StatusBadge status={store.status} />
          </View>
          <ChevronRight size={18} color={colors.textSecondary} />
        </Pressable>

        <Text style={styles.danger} onPress={() => setConfirmDelete(true)} accessibilityRole="button">
          Supprimer ma boutique
        </Text>
        {deleteError ? <Text style={[styles.hint, { color: colors.promo, textAlign: 'center' }]}>{deleteError}</Text> : null}
      </ScrollView>

      <StoreSheet
        visible={confirmDelete}
        title="Supprimer votre boutique ?"
        subtitle="La boutique, ses produits et ses photos seront supprimés de BoutiQ. Cette action est définitive."
        onClose={() => setConfirmDelete(false)}
      >
        <SheetAction
          icon={<Trash2 size={18} color={colors.white} strokeWidth={2} />}
          tint={colors.promo}
          label="Supprimer définitivement"
          onPress={async () => {
            setConfirmDelete(false);
            try {
              await deleteStoreEverywhere();
              router.replace('/');
            } catch (e) {
              setDeleteError((e as Error).message);
            }
          }}
        />
        <SheetAction icon={<ChevronRight size={18} color={colors.cognac} strokeWidth={2} />} label="Annuler" onPress={() => setConfirmDelete(false)} />
      </StoreSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  card: { padding: 16, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 12 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
  list: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  rowDetail: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSecondary },
  notice: { padding: 12, borderRadius: radii.md, backgroundColor: colors.tint, fontFamily: fonts.medium, fontSize: 13.5, color: colors.chocolate, lineHeight: 19 },
  danger: { fontFamily: fonts.medium, fontSize: 14, color: colors.promo, textAlign: 'center', paddingVertical: 8 },
});
