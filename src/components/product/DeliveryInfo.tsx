import { Check, ChevronDown, ChevronUp, Clock, MapPin, Truck } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radii } from '@/theme';
import type { DeliveryZone } from '@/types/seller';
import { countryOf, delayOf, etaText, sortZones, zoneFor } from '@/utils/delivery';
import { currencyLabel, groupDigits } from '@/utils/productForm';

const money = (z: DeliveryZone) => `${groupDigits(z.price)} ${currencyLabel(countryOf(z.country)?.name)}`;
const place = (z: DeliveryZone) => `${z.city ?? 'Tout le pays'}, ${countryOf(z.country)?.name ?? z.country}`;

/**
 * Livraison d'un produit, comme sur les grandes boutiques en ligne : « Livrer à … » (modifiable),
 * le prix pour cette destination et la date de livraison estimée. Sans zones : le texte du vendeur.
 */
export function DeliveryInfo({ zones, note, fallback, city }: { zones?: DeliveryZone[]; note?: string; fallback: string; city?: string }) {
  const sorted = useMemo(() => sortZones(zones ?? []), [zones]);
  const mine = zoneFor(zones, city);
  const [picked, setPicked] = useState<DeliveryZone | undefined>(undefined);
  const [open, setOpen] = useState(false);

  if (!sorted.length) {
    return (
      <View style={styles.card}>
        <Header />
        <Text style={styles.text}>{note?.trim() || fallback}</Text>
      </View>
    );
  }

  const zone = picked ?? mine ?? sorted[0];
  const eta = etaText(zone.delay);
  const unknownCity = !!city && !mine && !picked;

  return (
    <View style={styles.card}>
      <Header />

      <Pressable
        onPress={() => sorted.length > 1 && setOpen((o) => !o)}
        style={styles.dest}
        accessibilityRole="button"
        accessibilityLabel={`Livrer à ${place(zone)}${sorted.length > 1 ? ', changer' : ''}`}
        accessibilityState={{ expanded: open }}
      >
        <MapPin size={16} color={colors.textSecondary} strokeWidth={1.8} />
        <Text style={styles.destText} numberOfLines={1}>
          Livrer à <Text style={styles.destPlace}>{place(zone)}</Text>
        </Text>
        {sorted.length > 1 ? (
          <View style={styles.change}>
            <Text style={styles.changeText}>Changer</Text>
            {open ? <ChevronUp size={14} color={colors.cognac} /> : <ChevronDown size={14} color={colors.cognac} />}
          </View>
        ) : null}
      </Pressable>

      {unknownCity ? <Text style={styles.warn}>Pas encore de livraison prévue à {city}. Voici les zones du vendeur.</Text> : null}

      <Text style={[styles.price, zone.price === 0 && { color: colors.success }]}>{zone.price === 0 ? 'Livraison gratuite' : `Livraison ${money(zone)}`}</Text>
      {eta ? (
        <View style={styles.etaRow}>
          <Clock size={15} color={colors.success} strokeWidth={2} />
          <Text style={styles.eta}>{eta}</Text>
        </View>
      ) : null}
      {note?.trim() ? <Text style={styles.text}>{note.trim()}</Text> : null}

      {open ? (
        <View style={styles.list}>
          {sorted.map((z) => {
            const on = z === zone;
            const d = delayOf(z.delay);
            return (
              <Pressable
                key={`${z.country}-${z.city ?? '*'}`}
                onPress={() => {
                  setPicked(z);
                  setOpen(false);
                }}
                style={[styles.option, on && styles.optionOn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <Text style={styles.flag}>{countryOf(z.country)?.flag ?? '🌍'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionPlace} numberOfLines={1}>
                    {z.city ?? 'Tout le pays'}
                  </Text>
                  <Text style={styles.optionMeta} numberOfLines={1}>
                    {countryOf(z.country)?.name}
                    {d ? ` · ${d.label}` : ''}
                  </Text>
                </View>
                <Text style={[styles.optionPrice, z.price === 0 && { color: colors.success }]}>{z.price === 0 ? 'Gratuite' : money(z)}</Text>
                {on ? <Check size={16} color={colors.cognac} strokeWidth={2.4} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function Header() {
  return (
    <View style={styles.header}>
      <Truck size={19} color={colors.cognac} strokeWidth={1.7} />
      <Text style={styles.title}>Livraison</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 14, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.text },
  dest: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  destText: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, color: colors.textSecondary },
  destPlace: { fontFamily: fonts.semibold, color: colors.text },
  change: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  changeText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.cognac },
  warn: { fontFamily: fonts.medium, fontSize: 12.5, color: '#9A4A0B' },
  price: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  etaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eta: { fontFamily: fonts.semibold, fontSize: 14, color: colors.success },
  text: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSoft, lineHeight: 18 },
  list: { marginTop: 4, gap: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  optionOn: { borderColor: colors.cognac, backgroundColor: colors.tint },
  flag: { fontSize: 18 },
  optionPlace: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  optionMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
  optionPrice: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.cognac },
});
