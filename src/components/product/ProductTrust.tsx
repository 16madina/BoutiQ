import { MessageSquareText, ShieldCheck, Star, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { text } from '@/design/tokens';
import { colors, fonts, radii } from '@/theme';

type Method = 'online' | 'cash_on_delivery' | 'mobile_money';
const ALL: Method[] = ['online', 'cash_on_delivery', 'mobile_money'];

function Point({ icon: Icon, title, body }: { icon?: LucideIcon; title: string; body: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.dot}>{Icon ? <Icon size={15} strokeWidth={2} color={colors.success} /> : null}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.pointTitle}>{title}</Text>
        <Text style={styles.pointBody}>{body}</Text>
      </View>
    </View>
  );
}

/**
 * Paiement et protection : uniquement les règles réellement appliquées par BoutiQ
 * (conditions d'utilisation et fonctionnement des commandes). Aucune garantie inventée.
 */
export function ProtectionDetails({ methods }: { methods?: Method[] }) {
  const m = methods?.length ? methods : ALL;
  const online = m.includes('online');
  const ways = [online && 'Mobile Money en ligne', m.includes('cash_on_delivery') && 'espèces à la livraison', m.includes('mobile_money') && 'Mobile Money à la livraison'].filter(Boolean).join(', ');
  return (
    <View style={{ gap: 14 }}>
      <Point icon={ShieldCheck} title="Moyens de paiement" body={`${ways.charAt(0).toUpperCase()}${ways.slice(1)}.`} />
      {online ? (
        <Point
          icon={ShieldCheck}
          title="Paiement en ligne protégé"
          body="L’argent est gardé par BoutiQ et versé au vendeur quand vous confirmez la réception (ou 7 jours après l’envoi, sauf problème signalé)."
        />
      ) : null}
      <Point
        icon={ShieldCheck}
        title="Annulation et remboursement"
        body={`Vous pouvez annuler tant que le vendeur n’a pas confirmé la commande.${online ? ' Une commande payée en ligne puis annulée ou refusée est remboursée sur votre numéro Mobile Money.' : ''}`}
      />
      <Point icon={ShieldCheck} title="En cas de problème" body="Produit non conforme, abîmé ou non livré : écrivez au vendeur, puis touchez « Signaler un problème » dans votre commande. L’équipe BoutiQ examine chaque litige." />
      <Point icon={ShieldCheck} title="Retours" body="Pas de politique de retour commune : les retours se décident avec le vendeur. Demandez-lui avant de commander." />
    </View>
  );
}

/** Avis clients : seulement les vraies notes. Sans avis, un état vide discret. */
export function ReviewsSummary({ rating, count }: { rating: number; count: number }) {
  if (count <= 0) {
    return (
      <View style={styles.empty}>
        <MessageSquareText size={20} strokeWidth={1.7} color={colors.textSecondary} />
        <Text style={styles.emptyText}>Aucun avis pour le moment</Text>
      </View>
    );
  }
  return (
    <View style={styles.summary}>
      <Text style={styles.average}>{rating.toFixed(1).replace('.', ',')}</Text>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 2 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} size={16} color={colors.gold} fill={n <= Math.round(rating) ? colors.gold : 'transparent'} strokeWidth={1.6} />
          ))}
        </View>
        <Text style={text.caption}>
          {count} avis · note sur 5
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  point: { flexDirection: 'row', gap: 10 },
  dot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successBg, marginTop: 1 },
  pointTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  pointBody: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, color: colors.textSoft },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 16, paddingHorizontal: 16, borderRadius: radii.lg, backgroundColor: colors.backgroundAlt },
  emptyText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSecondary },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  average: { fontFamily: fonts.extrabold, fontSize: 34, letterSpacing: -1, color: colors.text },
});
