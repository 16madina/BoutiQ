import { router, useLocalSearchParams } from 'expo-router';
import { CircleCheck, CircleX } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { payinStatus } from '@/api/payments';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

type State = 'checking' | 'succeeded' | 'failed' | 'pending';

/**
 * Retour dans BoutiQ après avoir payé dans Wave ou Orange Money (FeexPay renvoie ici, avec ?payin=…).
 * On relit le statut chez FeexPay (via le serveur) jusqu'à la réponse finale.
 */
export default function PaymentReturnScreen() {
  const insets = useSafeAreaInsets();
  const { payin } = useLocalSearchParams<{ payin?: string }>();
  const [state, setState] = useState<State>(payin ? 'checking' : 'pending');

  useEffect(() => {
    if (!payin) return;
    let stop = false;
    let tries = 0;
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      tries += 1;
      try {
        const r = await payinStatus(payin);
        if (stop) return;
        if (r.status === 'succeeded') {
          haptics.success();
          return setState('succeeded');
        }
        if (r.status === 'failed') {
          haptics.medium();
          return setState('failed');
        }
      } catch {
        // Réseau instable : on réessaie.
      }
      if (stop) return;
      if (tries < 30) t = setTimeout(tick, 3000);
      else setState('pending');
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [payin]);

  const title =
    state === 'succeeded' ? 'Paiement reçu !' : state === 'failed' ? 'Paiement non abouti' : state === 'pending' ? 'Paiement en attente' : 'Vérification du paiement…';
  const text =
    state === 'succeeded'
      ? 'Votre commande est payée. Le vendeur la prépare et vous livre. Touchez « J’ai reçu ma commande » une fois livré.'
      : state === 'failed'
        ? 'Le paiement n’a pas été validé. La commande est annulée et aucun montant n’est gardé : vous pouvez réessayer.'
        : state === 'pending'
          ? 'Le paiement n’est pas encore confirmé. Vous le verrez dans vos commandes dès qu’il sera validé.'
          : 'Un instant, nous vérifions votre paiement auprès de l’opérateur.';

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 70, paddingBottom: insets.bottom + 24 }]}>
      <Animated.View entering={FadeInDown.duration(380)} style={{ alignItems: 'center', gap: 14 }}>
        <View style={[styles.icon, { backgroundColor: state === 'succeeded' ? colors.successBg : state === 'failed' ? colors.dangerBg : colors.tint }]}>
          {state === 'succeeded' ? (
            <CircleCheck size={40} color={colors.success} strokeWidth={1.8} />
          ) : state === 'failed' ? (
            <CircleX size={40} color={colors.promo} strokeWidth={1.8} />
          ) : (
            <ActivityIndicator color={colors.caramel} size="large" />
          )}
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
      </Animated.View>
      <View style={{ alignSelf: 'stretch', gap: 10 }}>
        <PrimaryButton label="Voir mes commandes" onPress={() => router.replace('/orders')} variant="caramel" style={{ height: 56 }} />
        <Text style={styles.link} onPress={() => router.replace('/')} accessibilityRole="button">
          Continuer mes achats
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24 },
  icon: { width: 84, height: 84, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.5, color: colors.text, textAlign: 'center' },
  text: { fontFamily: fonts.regular, fontSize: 15.5, lineHeight: 22, color: colors.textSecondary, textAlign: 'center', maxWidth: 340 },
  link: { fontFamily: fonts.semibold, fontSize: 15, color: colors.cognac, textAlign: 'center', paddingVertical: 8 },
});
