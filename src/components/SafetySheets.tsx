import { Ban, Check, CheckCircle2, Flag } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { REPORT_REASONS, submitReport, type ReportInput, type ReportReason } from '@/api/safety';
import { PrimaryButton } from '@/components/PrimaryButton';
import { FormField } from '@/components/seller/FormField';
import { SheetAction, StoreSheet } from '@/components/storefront/StoreSheet';
import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

/** Ce qu'on signale : la boutique, un produit ou une conversation. */
export type ReportSubject = Omit<ReportInput, 'reason' | 'comment'>;

interface ReportSheetProps {
  visible: boolean;
  onClose: () => void;
  subject: ReportSubject;
  /** « Signaler cette boutique », « Signaler ce produit »… */
  title: string;
  /** Proposé une fois le signalement envoyé : « Bloquer aussi cette boutique ». */
  blockLabel?: string;
  onBlock?: () => void;
}

/**
 * Signaler un contenu : motif (obligatoire), commentaire (facultatif), puis confirmation.
 * Le signalement arrive dans l'écran Modération ; l'équipe s'engage à le traiter sous 24 h.
 */
export function ReportSheet({ visible, onClose, subject, title, blockLabel, onBlock }: ReportSheetProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // Chaque ouverture repart d'un formulaire vide.
  useEffect(() => {
    if (visible) {
      setReason(null);
      setComment('');
      setError(null);
      setSent(false);
    }
  }, [visible]);

  const send = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      await submitReport({ ...subject, reason, comment });
      haptics.success();
      setSent(true);
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <StoreSheet visible={visible} onClose={onClose} title="Merci pour votre signalement" subtitle="L’équipe BoutiQ l’examine sous 24 heures. Les contenus qui ne respectent pas nos règles sont retirés et leurs auteurs exclus.">
        <View style={styles.done}>
          <CheckCircle2 size={44} color={colors.success} strokeWidth={1.6} />
        </View>
        {onBlock && blockLabel ? (
          <SheetAction
            icon={<Ban size={18} color={colors.white} strokeWidth={2} />}
            tint={colors.promo}
            label={blockLabel}
            detail="Vous ne verrez plus ses contenus et il ne pourra plus vous écrire"
            onPress={onBlock}
          />
        ) : null}
        <SheetAction icon={<Check size={18} color={colors.cognac} strokeWidth={2} />} label="Fermer" onPress={onClose} />
      </StoreSheet>
    );
  }

  return (
    <StoreSheet
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle="Pourquoi signalez-vous ce contenu ? Votre signalement reste anonyme pour la personne concernée."
      footer={
        <View style={{ gap: 8 }}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            label={busy ? 'Envoi…' : 'Envoyer le signalement'}
            icon={<Flag size={17} color={colors.white} strokeWidth={2} />}
            onPress={send}
            disabled={!reason || busy}
            style={{ height: 54 }}
          />
        </View>
      }
    >
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {REPORT_REASONS.map((r) => {
          const active = r.id === reason;
          return (
            <Pressable
              key={r.id}
              onPress={() => {
                haptics.selection();
                setReason(r.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={r.label}
              style={({ pressed }) => [styles.reason, active && styles.reasonActive, pressed && { opacity: 0.75 }]}
            >
              <View style={[styles.radio, active && styles.radioActive]}>{active ? <View style={styles.radioDot} /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.reasonLabel}>{r.label}</Text>
                <Text style={styles.reasonDetail}>{r.detail}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <FormField
        label="Commentaire"
        optional
        value={comment}
        onChangeText={(t) => setComment(t.slice(0, 1000))}
        placeholder="Ce que l’équipe doit savoir (facultatif)"
        multiline
      />
    </StoreSheet>
  );
}

interface BlockSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Nom de la boutique ou de la personne. */
  name: string;
  kind: 'store' | 'person';
  onConfirm: () => Promise<void>;
}

/** Confirmation avant de bloquer une boutique ou une personne. */
export function BlockSheet({ visible, onClose, name, kind, onConfirm }: BlockSheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (visible) setError(null);
  }, [visible]);

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      haptics.success();
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <StoreSheet
      visible={visible}
      onClose={onClose}
      title={`Bloquer ${name} ?`}
      subtitle={
        kind === 'store'
          ? 'Cette boutique disparaîtra de votre accueil et de vos recherches, et ne pourra plus vous écrire. Vous pourrez la débloquer dans Paramètres.'
          : 'Cette personne ne pourra plus vous écrire et la conversation disparaîtra de vos messages. Vous pourrez la débloquer dans Paramètres.'
      }
    >
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <SheetAction
        icon={<Ban size={18} color={colors.white} strokeWidth={2} />}
        tint={colors.promo}
        label={busy ? 'Un instant…' : 'Oui, bloquer'}
        onPress={confirm}
      />
      <SheetAction icon={<Check size={18} color={colors.cognac} strokeWidth={2} />} label="Annuler" onPress={onClose} />
    </StoreSheet>
  );
}

/** Menu « Signaler / Bloquer » (bouton ⋯ des pages produit, boutique et conversation). */
export function SafetyMenuSheet({
  visible,
  onClose,
  title,
  reportLabel,
  onReport,
  blockLabel,
  onBlock,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  reportLabel: string;
  onReport: () => void;
  blockLabel?: string;
  onBlock?: () => void;
}) {
  return (
    <StoreSheet visible={visible} onClose={onClose} title={title}>
      <SheetAction
        icon={<Flag size={18} color={colors.cognac} strokeWidth={1.9} />}
        label={reportLabel}
        detail="Contrefaçon, arnaque, contenu choquant, harcèlement…"
        onPress={onReport}
      />
      {onBlock && blockLabel ? (
        <SheetAction icon={<Ban size={18} color={colors.promo} strokeWidth={1.9} />} label={blockLabel} detail="Ne plus voir ses contenus ni recevoir ses messages" onPress={onBlock} />
      ) : null}
    </StoreSheet>
  );
}

interface SafetyFlowOptions {
  subject: ReportSubject;
  /** « Signaler cette boutique »… */
  reportLabel: string;
  /** Titre du menu ⋯ */
  menuTitle: string;
  /** Bloquer : nom affiché et action (absent si rien à bloquer, ex. sa propre boutique). */
  block?: { name: string; kind: 'store' | 'person'; label: string; run: () => Promise<void>; onDone?: () => void };
}

/**
 * Enchaîne menu ⋯ → Signaler → (Bloquer aussi) sans superposer deux feuilles :
 * une feuille se ferme avant que la suivante s'ouvre (obligatoire sur iPhone).
 */
export function useSafetyFlow({ subject, reportLabel, menuTitle, block }: SafetyFlowOptions) {
  const [step, setStep] = useState<'menu' | 'report' | 'block' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const go = useCallback((next: 'menu' | 'report' | 'block' | null) => {
    if (timer.current) clearTimeout(timer.current);
    setStep(null);
    if (next) timer.current = setTimeout(() => setStep(next), 380);
  }, []);
  const close = useCallback(() => go(null), [go]);

  const sheets = (
    <>
      <SafetyMenuSheet
        visible={step === 'menu'}
        onClose={close}
        title={menuTitle}
        reportLabel={reportLabel}
        onReport={() => go('report')}
        blockLabel={block?.label}
        onBlock={block ? () => go('block') : undefined}
      />
      <ReportSheet
        visible={step === 'report'}
        onClose={close}
        subject={subject}
        title={reportLabel}
        blockLabel={block?.label}
        onBlock={block ? () => go('block') : undefined}
      />
      {block ? (
        <BlockSheet
          visible={step === 'block'}
          onClose={close}
          name={block.name}
          kind={block.kind}
          onConfirm={async () => {
            await block.run();
            close();
            block.onDone?.();
          }}
        />
      ) : null}
    </>
  );

  return { openMenu: () => setStep('menu'), openReport: () => setStep('report'), openBlock: () => setStep('block'), sheets };
}

const styles = StyleSheet.create({
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reasonActive: { borderColor: colors.caramel, backgroundColor: colors.tint },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.sand, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: colors.caramel },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.caramel },
  reasonLabel: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  reasonDetail: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.textSecondary },
  done: { alignItems: 'center', paddingVertical: 6 },
  error: { padding: 12, borderRadius: radii.md, backgroundColor: colors.dangerBg, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.promo },
});
