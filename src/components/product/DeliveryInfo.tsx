import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, fonts, typography } from "@/theme";
import type { DeliveryZone } from "@/types/seller";
import {
  cheapestZone,
  countryOf,
  sortZones,
  zoneFor,
  zoneLabel,
} from "@/utils/delivery";
import { currencyLabel, groupDigits } from "@/utils/productForm";

const money = (z: DeliveryZone) =>
  z.price === 0
    ? "Gratuite"
    : `${groupDigits(z.price)} ${currencyLabel(countryOf(z.country)?.name)}`;

/**
 * Livraison d'un produit côté client : le prix pour sa ville (si on la connaît), sinon le prix
 * le plus bas, et la liste de toutes les zones à déplier.
 */
export function DeliveryInfo({
  zones,
  note,
  fallback,
  city,
}: {
  zones?: DeliveryZone[];
  note?: string;
  fallback: string;
  city?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!zones?.length)
    return <Text style={styles.text}>{note?.trim() || fallback}</Text>;

  const mine = zoneFor(zones, city);
  const cheapest = cheapestZone(zones)!;
  const headline = mine
    ? `${mine.city ? `À ${mine.city}` : `En ${countryOf(mine.country)?.name ?? ""}`} : ${money(mine)}`
    : cheapest.price === 0
      ? "Livraison gratuite dans certaines zones"
      : `À partir de ${money(cheapest)}`;
  const sorted = sortZones(zones);

  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.headline}>{headline}</Text>
      {note?.trim() ? <Text style={styles.text}>{note.trim()}</Text> : null}
      {city && !mine ? (
        <Text style={styles.text}>
          Pas encore de livraison prévue à {city} : demandez au vendeur.
        </Text>
      ) : null}
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={styles.toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.toggleText}>
          {open
            ? "Masquer les zones"
            : `Voir les ${zones.length} zone${zones.length > 1 ? "s" : ""} de livraison`}
        </Text>
        {open ? (
          <ChevronUp size={15} color={colors.cognac} />
        ) : (
          <ChevronDown size={15} color={colors.cognac} />
        )}
      </Pressable>
      {open
        ? sorted.map((z) => (
            <View key={`${z.country}-${z.city ?? "*"}`} style={styles.row}>
              <Text
                style={[
                  styles.zone,
                  mine === z && {
                    fontFamily: fonts.semibold,
                    color: colors.text,
                  },
                ]}
                numberOfLines={1}
              >
                {zoneLabel(z)}
              </Text>
              <Text
                style={[
                  styles.price,
                  z.price === 0 && { color: colors.success },
                ]}
              >
                {money(z)}
              </Text>
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headline: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
  text: { ...typography.caption, fontSize: 13, color: colors.textSoft },
  toggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  toggleText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.cognac,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  zone: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSoft,
  },
  price: { fontFamily: fonts.semibold, fontSize: 13, color: colors.cognac },
});
