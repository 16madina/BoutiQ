import { MapPin, Pencil, Plus, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FormField, SelectField } from "@/components/seller/FormField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { usePicker, usePickerResult } from "@/store/usePicker";
import { colors, fonts, radii } from "@/theme";
import type { DeliveryDelay, DeliveryZone } from "@/types/seller";
import {
  DELAYS,
  delayOf,
  citySuggestions,
  countryOf,
  norm,
  sortZones,
  zoneLabel,
} from "@/utils/delivery";
import { haptics } from "@/utils/haptics";
import { currencyLabel, groupDigits, toNumber } from "@/utils/productForm";

type Draft = {
  index: number | null;
  country: string;
  city: string;
  price: string;
  free: boolean;
  delay?: DeliveryDelay;
};

const money = (n: number, country: string) =>
  n === 0
    ? "Gratuite"
    : `${groupDigits(n)} ${currencyLabel(countryOf(country)?.name)}`;

/**
 * Zones de livraison d'un produit : un pays, une ville (facultative, sinon tout le pays) et
 * le prix. En tapant la ville, des villes du pays sont proposées.
 */
export function DeliveryZonesEditor({
  zones,
  onChange,
  defaultCountry,
}: {
  zones: DeliveryZone[];
  onChange: (zones: DeliveryZone[]) => void;
  /** Pays de la boutique (code), proposé pour la première zone. */
  defaultCountry: string;
}) {
  const openPicker = usePicker((s) => s.open);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  usePickerResult("deliveryCountry", (code) =>
    setDraft((d) =>
      d ? { ...d, country: code, city: d.country === code ? d.city : "" } : d,
    ),
  );

  const startNew = () => {
    haptics.selection();
    setError(null);
    // Nouvelle zone : même pays que la dernière ajoutée, sinon le pays de la boutique.
    const country = zones[zones.length - 1]?.country ?? defaultCountry;
    setDraft({ index: null, country, city: "", price: "", free: false, delay: zones[zones.length - 1]?.delay });
  };

  const edit = (i: number) => {
    const z = zones[i];
    setError(null);
    setDraft({
      index: i,
      country: z.country,
      city: z.city ?? "",
      price: z.price ? String(z.price) : "",
      free: z.price === 0,
      delay: z.delay,
    });
  };

  const remove = (i: number) => {
    haptics.selection();
    onChange(zones.filter((_, k) => k !== i));
    if (draft?.index === i) setDraft(null);
  };

  const save = () => {
    if (!draft) return;
    const price = draft.free ? 0 : toNumber(draft.price);
    if (!draft.free && !(price > 0)) {
      setError("Indiquez le prix de la livraison, ou choisissez « Gratuite ».");
      return;
    }
    const city = draft.city
      .trim()
      .replace(/\s+/g, " ")
      .replace(/^./, (c) => c.toUpperCase());
    const zone: DeliveryZone = {
      country: draft.country,
      ...(city ? { city } : {}),
      price,
      ...(draft.delay ? { delay: draft.delay } : {}),
    };
    // Même pays et même ville déjà présents : on remplace le prix.
    const same = zones.findIndex(
      (z, k) =>
        k !== draft.index &&
        z.country === zone.country &&
        norm(z.city ?? "") === norm(zone.city ?? ""),
    );
    let next = [...zones];
    if (draft.index != null) next[draft.index] = zone;
    else next.push(zone);
    if (same >= 0) next = next.filter((_, k) => k !== same);
    onChange(sortZones(next).slice(0, 30));
    haptics.success();
    setDraft(null);
    setError(null);
  };

  const country = draft ? countryOf(draft.country) : undefined;
  const taken = draft
    ? zones
        .filter(
          (z, k) => k !== draft.index && z.country === draft.country && z.city,
        )
        .map((z) => z.city!)
    : [];
  const suggestions = draft
    ? citySuggestions(draft.country, draft.city, taken).filter(
        (c) => norm(c) !== norm(draft.city),
      )
    : [];

  return (
    <View style={{ gap: 10 }}>
      {zones.length === 0 && !draft ? (
        <Text style={styles.hint}>
          Ajoutez les pays et les villes où vous livrez ce produit, avec le
          prix. Sans zone, la livraison se règle avec le client.
        </Text>
      ) : null}

      {zones.map((z, i) =>
        draft?.index === i ? null : (
          <View key={`${z.country}-${z.city ?? "*"}`} style={styles.zone}>
            <Pressable
              onPress={() => edit(i)}
              style={styles.zoneMain}
              accessibilityRole="button"
              accessibilityLabel={`Modifier ${zoneLabel(z)}`}
            >
              <Text style={styles.flag}>{countryOf(z.country)?.flag ?? "🌍"}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.zoneLabel} numberOfLines={1}>
                  {z.city ?? "Tout le pays"}
                </Text>
                <Text style={styles.zoneCountry} numberOfLines={1}>
                  {countryOf(z.country)?.name ?? z.country}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text
                  style={[
                    styles.zonePrice,
                    z.price === 0 && { color: colors.success },
                  ]}
                >
                  {money(z.price, z.country)}
                </Text>
                {delayOf(z.delay) ? (
                  <Text style={styles.zoneCountry}>{delayOf(z.delay)!.label}</Text>
                ) : null}
              </View>
            </Pressable>
            <Pressable
              onPress={() => edit(i)}
              hitSlop={6}
              style={styles.icon}
              accessibilityLabel="Modifier"
            >
              <Pencil
                size={16}
                color={colors.textSecondary}
                strokeWidth={1.8}
              />
            </Pressable>
            <Pressable
              onPress={() => remove(i)}
              hitSlop={6}
              style={styles.icon}
              accessibilityLabel="Supprimer cette zone"
            >
              <Trash2
                size={16}
                color={colors.textSecondary}
                strokeWidth={1.8}
              />
            </Pressable>
          </View>
        ),
      )}

      {draft ? (
        <View style={styles.card}>
          <SelectField
            label="Pays"
            value={country ? country.name : undefined}
            placeholder="Choisir"
            leading={
              <Text style={{ fontSize: 20 }}>{country?.flag ?? "🌍"}</Text>
            }
            onPress={() => openPicker("deliveryCountry", draft.country)}
          />
          <FormField
            label="Ville"
            optional
            value={draft.city}
            onChangeText={(t) => setDraft({ ...draft, city: t.slice(0, 60) })}
            placeholder={
              country
                ? `Ex. ${citySuggestions(draft.country, "", [], 1)[0] ?? "Capitale"}`
                : "Ville"
            }
            autoCapitalize="words"
            autoCorrect={false}
            prefix={
              <MapPin
                size={17}
                color={colors.textSecondary}
                strokeWidth={1.8}
              />
            }
            hint={
              draft.city.trim()
                ? undefined
                : `Laissez vide pour livrer partout ${country ? `en ${country.name}` : "dans ce pays"}.`
            }
          />
          {suggestions.length ? (
            <View style={styles.chips}>
              {suggestions.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => {
                    haptics.selection();
                    setDraft({ ...draft, city: c });
                  }}
                  style={styles.chip}
                  accessibilityRole="button"
                  accessibilityLabel={`Choisir ${c}`}
                >
                  <Text style={styles.chipText}>{c}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ gap: 8 }}>
            <FormField
              label="Prix de la livraison"
              value={draft.free ? "0" : groupDigits(toNumber(draft.price))}
              onChangeText={(t) => {
                setError(null);
                setDraft({ ...draft, price: String(toNumber(t)), free: false });
              }}
              keyboardType="number-pad"
              placeholder="Ex. 2 000"
              editable={!draft.free}
              suffix={
                <Text style={styles.currency}>
                  {currencyLabel(country?.name)}
                </Text>
              }
            />
            <Pressable
              onPress={() => {
                haptics.selection();
                setError(null);
                setDraft({ ...draft, free: !draft.free });
              }}
              style={[styles.free, draft.free && styles.freeOn]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: draft.free }}
            >
              <Text
                style={[styles.freeText, draft.free && { color: colors.white }]}
              >
                Livraison gratuite
              </Text>
            </Pressable>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={styles.fieldLabel}>
              Délai de livraison <Text style={styles.optional}>facultatif</Text>
            </Text>
            <View style={styles.chips}>
              {DELAYS.map((d) => {
                const on = draft.delay === d.key;
                return (
                  <Pressable
                    key={d.key}
                    onPress={() => {
                      haptics.selection();
                      setDraft({ ...draft, delay: on ? undefined : d.key });
                    }}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: colors.white }]}>{d.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <PrimaryButton
              label="Annuler"
              variant="light"
              onPress={() => setDraft(null)}
              style={{ flex: 1, height: 46 }}
            />
            <PrimaryButton
              label={draft.index == null ? "Ajouter" : "Enregistrer"}
              onPress={save}
              style={{ flex: 1, height: 46 }}
            />
          </View>
        </View>
      ) : (
        <Pressable
          onPress={startNew}
          style={styles.add}
          accessibilityRole="button"
        >
          <Plus size={18} color={colors.cognac} strokeWidth={2} />
          <Text style={styles.addText}>
            {zones.length
              ? "Ajouter une autre zone"
              : "Ajouter une zone de livraison"}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  zone: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 14,
    paddingRight: 6,
    minHeight: 52,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  zoneMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
  },
  flag: { fontSize: 20 },
  fieldLabel: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  optional: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSecondary },
  chipOn: { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary },
  zoneCountry: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary },
  zoneLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    color: colors.text,
  },
  zonePrice: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.cognac },
  icon: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.tint,
    borderWidth: 1,
    borderColor: colors.champagne,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: -4 },
  chip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  currency: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.textSecondary,
  },
  free: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  freeOn: { backgroundColor: colors.success, borderColor: colors.success },
  freeText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.promo },
  actions: { flexDirection: "row", gap: 10 },
  add: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.champagne,
    backgroundColor: colors.surface,
  },
  addText: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.cognac },
});
