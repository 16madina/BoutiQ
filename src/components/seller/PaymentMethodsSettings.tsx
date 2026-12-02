import { Banknote, CreditCard, Smartphone, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { savePaymentMethods } from '@/api/sellerSync';
import { useSeller } from '@/store/useSeller';
import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

type Method = 'online' | 'cash_on_delivery' | 'mobile_money';

export const ALL_METHODS: Method[] = ['online', 'cash_on_delivery', 'mobile_money'];

const OPTIONS: { id: Method; icon: LucideIcon; title: string; detail: string }[] = [
  { id: 'online', icon: CreditCard, title: 'Paiement en ligne avant la livraison', detail: 'Wave, Orange Money… : le client paie en commandant.' },
  { id: 'cash_on_delivery', icon: Banknote, title: 'Espèces à la livraison', detail: 'Le client paie le livreur à la réception.' },
  { id: 'mobile_money', icon: Smartphone, title: 'Mobile Money à la livraison', detail: 'Le client paie par Mobile Money à la réception.' },
];

/**
 * « Paiements acceptés » : le vendeur choisit comment ses clients peuvent payer (au moins un mode).
 * Le serveur refuse une commande avec un mode non accepté.
 */
export function PaymentMethodsSettings() {
  const methods = useSeller((s) => s.store?.paymentMethods) ?? ALL_METHODS;
  const [error, setError] = useState<string | null>(null);

  const toggle = async (id: Method, on: boolean) => {
    const next = on ? ALL_METHODS.filter((m) => m === id || methods.includes(m)) : methods.filter((m) => m !== id);
    if (!next.length) {
      haptics.medium();
      setError('Gardez au moins un mode de paiement.');
      return;
    }
    setError(null);
    haptics.selection();
    try {
      await savePaymentMethods(next);
    } catch (e) {
      setError((e as Error).message || 'Enregistrement impossible. Vérifiez votre connexion.');
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.list}>
        {OPTIONS.map((o, i) => {
          const on = methods.includes(o.id);
          const Icon = o.icon;
          return (
            <View key={o.id} style={[styles.row, i < OPTIONS.length - 1 && styles.rowBorder]}>
              <Icon size={20} color={colors.cognac} strokeWidth={1.8} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.title}>{o.title}</Text>
                <Text style={styles.detail}>{o.detail}</Text>
              </View>
              <Switch
                value={on}
                onValueChange={(v) => toggle(o.id, v)}
                trackColor={{ true: colors.cognac, false: colors.border }}
                thumbColor={colors.white}
                accessibilityLabel={o.title}
              />
            </View>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Text style={styles.hint}>Vos clients ne voient que les modes que vous acceptez.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  title: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.text },
  detail: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary, lineHeight: 17 },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.promo },
  hint: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
});
