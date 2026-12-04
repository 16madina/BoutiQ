import type { Store } from '@/types';

type Method = NonNullable<Store['paymentMethods']>[number];
const ALL: Method[] = ['online', 'cash_on_delivery', 'mobile_money'];

/** Résumé court des paiements acceptés par une boutique (bande « Paiement » de la vitrine). */
export function paymentSummary(methods?: Method[]): string {
  const m = methods?.length ? methods : ALL;
  const online = m.includes('online');
  const later = m.includes('cash_on_delivery') || m.includes('mobile_money');
  if (online && later) return 'En ligne ou à la livraison';
  if (online) return 'Mobile Money, payé en ligne';
  if (m.includes('cash_on_delivery') && m.includes('mobile_money')) return 'Mobile Money ou espèces à la livraison';
  return m.includes('mobile_money') ? 'Mobile Money à la livraison' : 'Espèces à la livraison';
}
