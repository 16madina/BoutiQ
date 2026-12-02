import { useFocusEffect } from 'expo-router';
import { BellRing, Check, Send, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeAgo } from '@/api/account';
import {
  AUDIENCES,
  PUSH_TEMPLATES,
  fetchAudienceCount,
  fetchBroadcasts,
  fillTemplate,
  sendBroadcast,
  type Audience,
  type Broadcast,
  type PushTemplate,
} from '@/api/admin';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { FormField } from '@/components/seller/FormField';
import { SheetAction, StoreSheet } from '@/components/storefront/StoreSheet';
import { colors, fonts, radii, spacing } from '@/theme';
import { haptics } from '@/utils/haptics';

const audienceLabel = (a: Audience) => AUDIENCES.find((x) => x.id === a)?.label ?? a;

/**
 * Notifications push à tout un public : modèles prêts à l'emploi (bienvenue, code promo,
 * comptes non confirmés…), choix du public, aperçu, confirmation, historique.
 * Chaque envoi apparaît aussi dans les Notifications de l'app.
 */
export default function AdminPush() {
  const insets = useSafeAreaInsets();
  const [template, setTemplate] = useState<PushTemplate | null>(null);
  const [field, setField] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [count, setCount] = useState<{ accounts: number; devices: number } | null>(null);
  const [history, setHistory] = useState<Broadcast[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const loadHistory = useCallback(() => {
    fetchBroadcasts().then(setHistory, () => setHistory([]));
  }, []);
  useFocusEffect(loadHistory);

  useEffect(() => {
    setCount(null);
    fetchAudienceCount(audience).then(setCount, (e) => setError((e as Error).message));
  }, [audience]);

  const pick = (t: PushTemplate) => {
    haptics.selection();
    setTemplate(t);
    setField('');
    setAudience(t.audience);
    setTitle(t.title);
    setBody(t.body);
    setDone(null);
    setError(null);
  };

  // Le champ du modèle (ex. code promo) est remplacé dans le titre et le texte.
  const values = template?.field ? { [template.field.key]: field } : {};
  const finalTitle = fillTemplate(title, values).trim();
  const finalBody = fillTemplate(body, values).trim();
  const missing = /\{\w+\}/.test(finalTitle + finalBody);
  const ready = !missing && finalTitle.length > 0 && finalTitle.length <= 80 && finalBody.length > 0 && finalBody.length <= 500;

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const n = await sendBroadcast(audience, finalTitle, finalBody);
      haptics.success();
      setDone(`Envoyé à ${n} compte${n > 1 ? 's' : ''}. Le message apparaît dans leurs notifications et sur les téléphones où les notifications sont activées.`);
      setConfirm(false);
      setTemplate(null);
      setField('');
      setTitle('');
      setBody('');
      loadHistory();
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Notifications push" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: insets.bottom + 40, gap: 18 }} keyboardShouldPersistTaps="handled">
        {done ? <Text style={styles.done}>{done}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={{ gap: 10 }}>
          <Text style={styles.section}>Modèles</Text>
          <View style={styles.chips}>
            {PUSH_TEMPLATES.map((t) => {
              const on = template?.id === t.id;
              return (
                <Pressable key={t.id} onPress={() => pick(t)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipText, on && { color: colors.white }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <Text style={styles.section}>Destinataires</Text>
          <View style={styles.audiences}>
            {AUDIENCES.map((a) => {
              const on = audience === a.id;
              return (
                <Pressable key={a.id} onPress={() => setAudience(a.id)} style={[styles.audience, on && styles.audienceOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                  <View style={[styles.radio, on && styles.radioOn]}>{on ? <Check size={12} color={colors.white} strokeWidth={3} /> : null}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.audienceLabel}>{a.label}</Text>
                    <Text style={styles.audienceDetail}>{a.detail}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.count}>
            {count
              ? `${count.accounts} compte${count.accounts > 1 ? 's' : ''} · ${count.devices} téléphone${count.devices > 1 ? 's' : ''} recevront la notification push`
              : 'Calcul…'}
          </Text>
        </View>

        <View style={{ gap: 12 }}>
          <Text style={styles.section}>Message</Text>
          {template?.field ? (
            <FormField label={template.field.label} value={field} onChangeText={setField} placeholder={template.field.placeholder} autoCapitalize={template.field.key === 'code' ? 'characters' : 'sentences'} />
          ) : null}
          <FormField label="Titre" value={title} onChangeText={(t) => setTitle(t.slice(0, 80))} placeholder="Ex. Bienvenue sur BoutiQ" hint={`${finalTitle.length}/80`} />
          <FormField label="Texte" value={body} onChangeText={(t) => setBody(t.slice(0, 500))} placeholder="Ce que les utilisateurs liront" multiline hint={`${finalBody.length}/500`} />
        </View>

        {finalTitle || finalBody ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.section}>Aperçu</Text>
            <View style={styles.preview}>
              <View style={styles.previewIcon}>
                <BellRing size={18} color={colors.white} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.previewApp}>BOUTIQ · maintenant</Text>
                <Text style={styles.previewTitle}>{finalTitle || 'Titre'}</Text>
                <Text style={styles.previewBody}>{finalBody || 'Texte'}</Text>
              </View>
            </View>
            {missing ? <Text style={styles.warn}>Complétez le champ « {template?.field?.label} » ci-dessus.</Text> : null}
          </View>
        ) : null}

        <PrimaryButton
          label="Envoyer"
          icon={<Send size={18} color={colors.white} strokeWidth={2} />}
          onPress={() => setConfirm(true)}
          disabled={!ready || !count?.accounts}
          style={{ height: 54 }}
        />

        <View style={{ gap: 10 }}>
          <Text style={styles.section}>Derniers envois</Text>
          {history == null ? (
            <ActivityIndicator color={colors.caramel} />
          ) : history.length === 0 ? (
            <Text style={styles.empty}>Aucun envoi pour l’instant.</Text>
          ) : (
            history.map((h) => (
              <View key={h.id} style={styles.hist}>
                <Text style={styles.histTitle} numberOfLines={1}>
                  {h.title}
                </Text>
                <Text style={styles.histBody} numberOfLines={2}>
                  {h.body}
                </Text>
                <Text style={styles.histMeta}>
                  {audienceLabel(h.audience)} · {h.recipients} compte{h.recipients > 1 ? 's' : ''} · {timeAgo(h.at)}
                </Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <StoreSheet
        visible={confirm}
        title="Envoyer cette notification ?"
        subtitle={`${audienceLabel(audience)} : ${count?.accounts ?? 0} compte${(count?.accounts ?? 0) > 1 ? 's' : ''}. Un envoi ne peut pas être annulé.`}
        onClose={() => setConfirm(false)}
      >
        <SheetAction icon={<Send size={18} color={colors.white} strokeWidth={2} />} tint={colors.success} label={busy ? 'Envoi…' : 'Oui, envoyer'} onPress={send} />
        <SheetAction icon={<X size={18} color={colors.cognac} strokeWidth={2} />} label="Annuler" onPress={() => setConfirm(false)} />
      </StoreSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  section: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  done: { padding: 12, borderRadius: radii.md, backgroundColor: '#E3F2E5', fontFamily: fonts.medium, fontSize: 13.5, color: colors.success, lineHeight: 19 },
  error: { padding: 12, borderRadius: radii.md, backgroundColor: colors.tint, fontFamily: fonts.medium, fontSize: 13.5, color: colors.chocolate, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary },
  chipText: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.text },
  audiences: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  audience: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  audienceOn: { backgroundColor: colors.tint },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.cognac, borderColor: colors.cognac },
  audienceLabel: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  audienceDetail: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
  count: { fontFamily: fonts.medium, fontSize: 13, color: colors.cognac },
  preview: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 20, backgroundColor: 'rgba(240,236,230,0.95)', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  previewIcon: { width: 36, height: 36, borderRadius: 9, backgroundColor: colors.chocolate, alignItems: 'center', justifyContent: 'center' },
  previewApp: { fontFamily: fonts.medium, fontSize: 11, color: colors.textSecondary, letterSpacing: 0.4 },
  previewTitle: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.text },
  previewBody: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.textSoft, lineHeight: 19 },
  warn: { fontFamily: fonts.medium, fontSize: 13, color: '#9A4A0B' },
  empty: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.textSecondary },
  hist: { padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: 3 },
  histTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  histBody: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSoft, lineHeight: 18 },
  histMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
});
