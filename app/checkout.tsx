import { router } from "expo-router";
import {
  Banknote,
  CircleCheck,
  CreditCard,
  ShieldCheck,
  Smartphone,
  TicketPercent,
  TriangleAlert,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as ExpoLinking from "expo-linking";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  groupCart,
  MOBILE_MONEY,
  placeOrders,
  pullProfile,
  lastDelivery,
  saveProfile,
  setOrderStatus,
  type MobileMoney,
  type PaymentMethod,
} from "@/api/account";
import {
  channelLabel,
  countryPayments,
  mobileMoneyPhoneOk,
  payinStatus,
  payOrders,
  usePaymentService,
  type PayChannel,
} from "@/api/payments";
import { checkPromoCode, cleanPromoCode, type PromoCheck } from "@/api/promo";
import { useRemoteCatalog } from "@/api/remoteCatalog";
import { useAccountStatus } from "@/api/accountStatus";
import { EmptyState } from "@/components/EmptyState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { PayChannelPicker } from "@/components/PayChannelPicker";
import { FormField } from "@/components/seller/FormField";
import { supabaseEnabled } from "@/lib/supabase";
import { useAuth } from "@/store/useAuth";
import { useProfile } from "@/store/useProfile";
import { useSeller } from "@/store/useSeller";
import { useShop } from "@/store/useShop";
import { peekProduct } from "@/api/catalog";
import { colors, fonts, radii, shadows, spacing, typography } from "@/theme";
import {
  cheapestZone,
  citySuggestions,
  countryCode,
  estimateDelivery,
  etaText,
} from "@/utils/delivery";
import { deviceCountry, dialFor, phoneDigits } from "@/utils/prefill";
import { formatFCFA } from "@/utils/format";
import { haptics } from "@/utils/haptics";

/** Commander : adresse de livraison, mode de paiement, récapitulatif, confirmation. */
export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const cart = useShop((s) => s.cart);
  const removeLines = useShop((s) => s.removeLines);
  const ownSlug = useSeller((s) => s.store?.slug);
  const profile = useProfile();
  // Le catalogue en ligne peut arriver après l'ouverture de l'écran : on recalcule alors le panier.
  const syncedAt = useRemoteCatalog((s) => s.syncedAt);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(
    () => groupCart(cart, ownSlug).filter((g) => g.state === "orderable"),
    [cart, ownSlug, syncedAt],
  );
  const savedCodes = useShop((s) => s.promoCodes);
  const setPromoCode = useShop((s) => s.setPromoCode);
  // Codes promo : la réduction affichée vient de la base (elle est recalculée à la commande).
  const [applied, setApplied] = useState<Record<string, PromoCheck>>({});
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [codeErrors, setCodeErrors] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState<string | null>(null);
  const subtotal = groups.reduce((n, g) => n + g.total, 0);
  const savings = groups.reduce(
    (n, g) => n + (applied[g.storeKey]?.discount ?? 0),
    0,
  );
  const total = subtotal - savings;

  const applyCode = async (
    storeKey: string,
    remoteId: string | undefined,
    amount: number,
    raw: string,
  ) => {
    const code = cleanPromoCode(raw);
    if (!remoteId || !code) return;
    setChecking(storeKey);
    setCodeErrors((e) => ({ ...e, [storeKey]: "" }));
    try {
      const result = await checkPromoCode(remoteId, code, amount);
      setApplied((a) => ({ ...a, [storeKey]: result }));
      setPromoCode(storeKey, result.code);
      haptics.success();
    } catch (e) {
      setApplied((a) => {
        const next = { ...a };
        delete next[storeKey];
        return next;
      });
      setCodeErrors((errs) => ({ ...errs, [storeKey]: (e as Error).message }));
    } finally {
      setChecking(null);
    }
  };

  const removeCode = (storeKey: string) => {
    haptics.selection();
    setPromoCode(storeKey, null);
    setCodeInputs((i) => ({ ...i, [storeKey]: "" }));
    setApplied((a) => {
      const next = { ...a };
      delete next[storeKey];
      return next;
    });
  };

  // Codes activés depuis une fiche produit, et montants qui changent : on revérifie.
  const cartKey = groups
    .map((g) => `${g.storeKey}:${g.total}:${savedCodes[g.storeKey] ?? ""}`)
    .join("|");
  useEffect(() => {
    for (const g of groups) {
      const saved = savedCodes[g.storeKey];
      if (!saved) continue;
      setCodeInputs((i) => (i[g.storeKey] ? i : { ...i, [g.storeKey]: saved }));
      applyCode(g.storeKey, g.remoteId, g.total, saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);

  // Livraison préremplie avec tout ce qu'on sait déjà (le client peut tout modifier) :
  // profil, compte, sa boutique s'il vend, sa dernière commande ; sinon l'indicatif de son pays.
  const accountPhone = useAuth((s) => s.session?.phone) ?? "";
  const sellerStore = useSeller((s) => s.store);
  const sellerDetails = useSeller((s) => s.details);
  const knownPhone =
    profile.phone ||
    accountPhone ||
    sellerDetails?.phone ||
    sellerDetails?.whatsapp ||
    "";
  const knownCity = profile.city || sellerStore?.city || "";
  const dial = dialFor(countryCode(sellerStore?.country) ?? deviceCountry());
  const [name, setName] = useState(profile.fullName);
  const [phone, setPhone] = useState(knownPhone || (dial ? `${dial} ` : ""));
  const [city, setCity] = useState(knownCity);
  const [address, setAddress] = useState(profile.address);
  const prefilled = !!(name || knownPhone || knownCity || profile.address);
  // Profil relu en ligne (autre téléphone, première ouverture) et dernière commande :
  // complètent seulement les champs encore vides.
  useEffect(() => {
    pullProfile().catch(() => {});
    lastDelivery()
      .then((d) => {
        if (!d) return;
        setName((v) => v || d.name);
        setPhone((v) => (phoneDigits(v) > 4 ? v : d.phone || v));
        setCity((v) => v || d.city);
        setAddress((v) => v || d.address || "");
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    setName((v) => v || profile.fullName);
    setPhone((v) => (phoneDigits(v) > 4 ? v : knownPhone || v));
    setCity((v) => v || knownCity);
    setAddress((v) => v || profile.address);
  }, [profile.fullName, knownPhone, knownCity, profile.address]);
  // Villes proposées : celles des zones de livraison des articles du panier (sinon les grandes
  // villes de leurs pays), pour remplir la ville d'un toucher et voir tout de suite les frais.
  const cartZones = groups.flatMap((g) =>
    g.lines.flatMap((l) => peekProduct(l.productId)?.deliveryZones ?? []),
  );
  const cityChoices = [
    ...new Set([
      ...cartZones.filter((z) => z.city).map((z) => z.city!),
      ...cartZones
        .filter((z) => !z.city)
        .flatMap((z) => citySuggestions(z.country, "", [], 3)),
    ]),
  ].slice(0, 8);
  // Livraison estimée par boutique (une livraison par boutique), d'après la ville saisie.
  const deliveries = Object.fromEntries(
    groups.map((g) => [
      g.storeKey,
      estimateDelivery(
        g.lines.map((l) => peekProduct(l.productId)?.deliveryZones),
        city,
        g.country,
      ),
    ]),
  );
  const shipList = Object.values(deliveries).filter(
    (d): d is NonNullable<typeof d> => !!d,
  );
  const shipKnown = shipList.some((d) => d.price != null);
  const shipUnknown = shipList.some((d) => d.price == null);
  const shipTotal = shipList.reduce((n, d) => n + (d.price ?? 0), 0);
  const shipCount = shipList.filter((d) => d.price != null).length;
  // Total payé : articles + livraisons connues (le serveur fait le même calcul).
  const grand = total + shipTotal;
  const [note, setNote] = useState("");
  // Mode préféré du client ; chaque boutique applique le sien si elle ne l'accepte pas (voir plus bas).
  const [payment, setPayment] = useState<PaymentMethod>("cash_on_delivery");
  const [provider, setProvider] = useState<MobileMoney | undefined>();
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  // Après la commande : « Enregistrer ces informations pour la prochaine fois ? »
  const [toSave, setToSave] = useState<{
    fullName: string;
    phone: string;
    city: string;
    address: string;
  } | null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);

  // Paiement en ligne (FeexPay) : proposé si le service est ouvert et que toutes les boutiques sont dans un pays couvert.
  const service = usePaymentService((s) => s.service);
  const loadService = usePaymentService((s) => s.load);
  useEffect(() => {
    loadService();
  }, [loadService]);
  // Les réseaux proposés sont ceux du pays des boutiques (Wave et Orange au Sénégal, MTN et Moov au Bénin…).
  // Pays du paiement en ligne : celui des boutiques qui l'acceptent (un seul paiement Mobile Money
  // pour toutes les commandes payées maintenant, donc un seul pays).
  const payCountry = countryPayments(
    (groups.find((g) => g.paymentMethods.includes("online")) ?? groups[0])
      ?.country,
  );
  const onlineOk = (g: (typeof groups)[number]) =>
    !!service?.available &&
    payCountry.provider === "feexpay" &&
    countryPayments(g.country).code === payCountry.code;
  const canPayOnline = groups.some(
    (g) => g.paymentMethods.includes("online") && onlineOk(g),
  );
  // Modes proposés au client : ceux qu'au moins une boutique accepte.
  const offered = (
    ["online", "cash_on_delivery", "mobile_money"] as PaymentMethod[]
  ).filter((m) =>
    m === "online"
      ? canPayOnline
      : groups.some((g) => g.paymentMethods.includes(m)),
  );
  const pref: PaymentMethod = offered.includes(payment)
    ? payment
    : (offered[0] ?? "cash_on_delivery");
  // Mode de chaque boutique : celui choisi par le client s'il est accepté, sinon le plus proche
  // (une boutique « paiement en ligne seulement » est payée maintenant, les autres à la livraison).
  const methodFor = (g: (typeof groups)[number]): PaymentMethod | null => {
    const order: PaymentMethod[] =
      pref === "online"
        ? ["online", "cash_on_delivery", "mobile_money"]
        : pref === "cash_on_delivery"
          ? ["cash_on_delivery", "mobile_money", "online"]
          : ["mobile_money", "cash_on_delivery", "online"];
    return (
      order.find(
        (m) => g.paymentMethods.includes(m) && (m !== "online" || onlineOk(g)),
      ) ?? null
    );
  };
  const methods = Object.fromEntries(
    groups.map((g) => [g.storeKey, methodFor(g)]),
  ) as Record<string, PaymentMethod | null>;
  const blocked = groups.filter((g) => !methods[g.storeKey]);
  const anyOnline = groups.some((g) => methods[g.storeKey] === "online");
  const anyMobileMoney = groups.some(
    (g) => methods[g.storeKey] === "mobile_money",
  );
  // Montant d'une boutique : articles (après code promo) + sa livraison connue.
  const groupAmount = (g: (typeof groups)[number]) =>
    g.total -
    (applied[g.storeKey]?.discount ?? 0) +
    (deliveries[g.storeKey]?.price ?? 0);
  const nowAmount = groups
    .filter((g) => methods[g.storeKey] === "online")
    .reduce((n, g) => n + groupAmount(g), 0);
  const laterAmount = grand - nowAmount;
  const mixed =
    anyOnline &&
    groups.some((g) => methods[g.storeKey] && methods[g.storeKey] !== "online");
  const payChannels = payCountry.payinChannels;
  const [payChannel, setPayChannel] = useState<PayChannel | undefined>();
  const [payPhone, setPayPhone] = useState(profile.phone || accountPhone);
  useEffect(() => {
    setPayPhone((v) => v || profile.phone || accountPhone);
  }, [profile.phone, accountPhone]);
  const [paying, setPaying] = useState<{
    payinId: string;
    url?: string;
    redirect: boolean;
    ids: string[];
    /** Montant payé maintenant et nombre total de commandes (avec celles payées à la livraison). */
    amount: number;
    total: number;
  } | null>(null);
  const [paidOnline, setPaidOnline] = useState(false);
  const [laterCount, setLaterCount] = useState(0);

  // Suivi du paiement : on demande le statut toutes les 4 secondes, au plus 4 minutes.
  useEffect(() => {
    if (!paying) return;
    let stop = false;
    let tries = 0;
    let running = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (stop || running) return;
      running = true;
      tries += 1;
      try {
        const r = await payinStatus(paying.payinId);
        if (r.status === "succeeded") {
          removeLines(groups.flatMap((g) => g.lines));
          groups.forEach((g) => setPromoCode(g.storeKey, null));
          haptics.success();
          setPaidOnline(true);
          setDone(paying.total);
          setPaying(null);
          return;
        }
        if (r.status === "failed") {
          haptics.medium();
          setError(
            withLater(
              "Le paiement n’a pas abouti. La commande est annulée : vous pouvez réessayer.",
              paying.total - paying.ids.length,
            ),
          );
          setPaying(null);
          return;
        }
      } catch {
        // Réseau instable : on réessaie au prochain tour.
      } finally {
        running = false;
      }
      if (stop) return;
      clearTimeout(t);
      if (tries < 60) t = setTimeout(tick, 4000);
      else {
        setError(
          "Le paiement est toujours en attente. Vous le retrouverez dans vos commandes dès qu’il sera validé.",
        );
        setPaying(null);
      }
    };
    t = setTimeout(tick, 4000);
    // Retour dans l'app après avoir validé dans Wave ou Orange : on vérifie tout de suite.
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || stop) return;
      clearTimeout(t);
      t = setTimeout(tick, 300);
    });
    return () => {
      stop = true;
      clearTimeout(t);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paying?.payinId]);

  // E-mail pas encore vérifié : la commande est refusée (le serveur le vérifie aussi).
  const unverified = useAccountStatus((s) => s.status?.emailVerified === false);
  // Pas de compte (ou session expirée) : on envoie vers la connexion, le panier reste.
  const signedIn = useAuth((s) => !!s.session) || !supabaseEnabled;
  const signIn = () =>
    router.push({ pathname: "/auth", params: { next: "/checkout" } });
  const errors = {
    verified: unverified
      ? "Vérifiez d’abord votre adresse e-mail : Profil → « Vérifier mon e-mail »."
      : null,
    name: name.trim().length < 2 ? "Indiquez votre nom." : null,
    phone:
      phone.replace(/\D/g, "").length < 8
        ? "Indiquez un numéro joignable."
        : null,
    city: city.trim().length < 2 ? "Indiquez votre ville." : null,
    method: blocked.length
      ? `« ${blocked[0].storeName} » accepte seulement le paiement en ligne, pas encore disponible pour cette commande. Retirez ses articles du panier pour commander le reste.`
      : null,
    provider:
      anyMobileMoney && !provider
        ? "Choisissez votre service Mobile Money."
        : null,
    payChannel:
      anyOnline && !payChannel
        ? "Choisissez votre service Mobile Money."
        : null,
    payPhone:
      anyOnline && !mobileMoneyPhoneOk(payCountry, payPhone)
        ? `Numéro Mobile Money : ${payCountry.digits} chiffres, par exemple ${payCountry.example}.`
        : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);
  // Ce qui manque encore, affiché en bas près du bouton (le champ concerné peut être hors de l'écran).
  const missing = showErrors
    ? (Object.values(errors).find(Boolean) ?? null)
    : null;

  const confirm = async () => {
    if (busyRef.current) return; // pas de double commande
    if (!valid) {
      setShowErrors(true);
      haptics.medium();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const placed = await placeOrders(
        groups,
        {
          name: name.trim(),
          phone: phone.trim(),
          city: city.trim(),
          address: address.trim() || undefined,
        },
        methods as Record<string, PaymentMethod>,
        provider,
        note.trim(),
        Object.fromEntries(
          Object.entries(applied).map(([key, promo]) => [key, promo.code]),
        ),
      );
      // Informations nouvelles ou différentes de celles enregistrées : on proposera de les garder.
      const entered = {
        fullName: name.trim(),
        phone: phone.trim(),
        city: city.trim(),
        address: address.trim(),
      };
      if (
        entered.fullName !== profile.fullName.trim() ||
        entered.phone !== profile.phone.trim() ||
        entered.city !== profile.city.trim() ||
        entered.address !== profile.address.trim()
      )
        setToSave(entered);
      const ids = placed.filter((o) => o.payment === "online").map((o) => o.id);
      // Commandes payées à la livraison : envoyées, on les retire du panier tout de suite.
      const later = placed
        .filter((o) => o.payment !== "online")
        .map((o) => o.storeKey);
      setLaterCount(later.length);
      removeLines(
        groups
          .filter((g) => later.includes(g.storeKey))
          .flatMap((g) => g.lines),
      );
      later.forEach((k) => setPromoCode(k, null));
      if (ids.length && payChannel) {
        // Commandes créées « en attente de paiement » : on lance le paiement Mobile Money.
        let r;
        try {
          // Après Wave ou Orange, le client revient sur BoutiQ (écran « paiement »), plus sur le site FeexPay.
          r = await payOrders(
            ids,
            payChannel,
            payPhone,
            ExpoLinking.createURL("/payment-return"),
          );
        } catch (e) {
          // Paiement impossible à lancer : les commandes à payer maintenant sont annulées (le stock est rendu).
          await Promise.allSettled(
            ids.map((id) => setOrderStatus(id, "cancelled")),
          );
          throw new Error(withLater((e as Error).message, later.length));
        }
        if (r.status === "failed")
          throw new Error(
            withLater(
              "Le paiement a été refusé. Vérifiez votre numéro et votre solde, puis réessayez.",
              later.length,
            ),
          );
        const redirect = !!r.paymentUrl;
        if (r.status === "succeeded") {
          removeLines(groups.flatMap((g) => g.lines));
          groups.forEach((g) => setPromoCode(g.storeKey, null));
          haptics.success();
          setPaidOnline(true);
          setDone(placed.length);
          return;
        }
        setPaying({
          payinId: r.payinId,
          url: r.paymentUrl,
          redirect,
          ids,
          amount: nowAmount,
          total: placed.length,
        });
        if (r.paymentUrl) Linking.openURL(r.paymentUrl).catch(() => {});
        return;
      }
      haptics.success();
      setDone(placed.length);
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  if (done != null) {
    return (
      <View
        style={[
          styles.screen,
          styles.done,
          { paddingTop: insets.top + 70, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <Animated.View
          entering={FadeInDown.duration(380)}
          style={{ alignItems: "center", gap: 14 }}
        >
          <View style={styles.doneIcon}>
            <CircleCheck size={40} color={colors.success} strokeWidth={1.8} />
          </View>
          <Text style={styles.doneTitle}>
            {paidOnline
              ? "Paiement reçu !"
              : done > 1
                ? `${done} commandes envoyées !`
                : "Commande envoyée !"}
          </Text>
          <Text style={styles.doneText}>
            {paidOnline && laterCount
              ? `Le paiement en ligne est reçu. ${laterCount > 1 ? "Les autres commandes se paient" : "L’autre commande se paie"} à la réception. Touchez « J’ai reçu ma commande » une fois livré.`
              : paidOnline
                ? "Votre commande est payée. Le vendeur la prépare et vous livre. Touchez « J’ai reçu ma commande » une fois livré."
                : "Le vendeur va confirmer et vous livrer. Vous payez à la réception. Touchez « J’ai reçu ma commande » une fois livré."}
          </Text>
        </Animated.View>
        {toSave && saved == null ? (
          <View style={styles.saveCard}>
            <Text style={styles.saveTitle}>
              Enregistrer ces informations pour la prochaine fois ?
            </Text>
            <Text style={styles.saveText}>
              {[
                toSave.fullName,
                toSave.phone,
                [toSave.address, toSave.city].filter(Boolean).join(", "),
              ]
                .filter(Boolean)
                .join("\n")}
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <PrimaryButton
                label="Non merci"
                variant="light"
                onPress={() => setSaved(false)}
                style={{ flex: 1, height: 46 }}
              />
              <PrimaryButton
                label="Oui, enregistrer"
                onPress={() => {
                  saveProfile(toSave).catch(() => {});
                  haptics.success();
                  setSaved(true);
                }}
                style={{ flex: 1, height: 46 }}
              />
            </View>
          </View>
        ) : saved ? (
          <Text style={styles.savedText}>
            Vos informations sont enregistrées. Vous pouvez les modifier dans
            votre Profil.
          </Text>
        ) : null}
        <View style={{ alignSelf: "stretch", gap: 10 }}>
          <PrimaryButton
            label="Suivre ma commande"
            onPress={() => router.replace("/orders")}
            variant="caramel"
            style={{ height: 56 }}
          />
          <Text
            style={styles.link}
            onPress={() => router.replace("/")}
            accessibilityRole="button"
          >
            Continuer mes achats
          </Text>
        </View>
      </View>
    );
  }

  // Paiement lancé : le client valide sur son téléphone (MTN, Moov) ou dans l'appli de l'opérateur (Wave, Orange).
  if (paying) {
    const label = payChannel ? channelLabel(payChannel) : "Mobile Money";
    return (
      <View
        style={[
          styles.screen,
          styles.done,
          { paddingTop: insets.top + 70, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <Animated.View
          entering={FadeInDown.duration(380)}
          style={{ alignItems: "center", gap: 14 }}
        >
          <View style={[styles.doneIcon, { backgroundColor: colors.tint }]}>
            <ActivityIndicator color={colors.caramel} size="large" />
          </View>
          <Text style={styles.doneTitle}>Paiement en cours</Text>
          <Text style={styles.doneText}>
            {paying.redirect
              ? `Terminez le paiement dans ${label}, puis revenez ici. La page se met à jour toute seule.`
              : `Validez le paiement de ${formatFCFA(paying.amount)} sur votre téléphone (${label}). La page se met à jour toute seule.`}
          </Text>
        </Animated.View>
        <View style={{ alignSelf: "stretch", gap: 10 }}>
          {paying.url ? (
            <PrimaryButton
              label={`Ouvrir ${label}`}
              onPress={() => Linking.openURL(paying.url!).catch(() => {})}
              variant="caramel"
              style={{ height: 56 }}
            />
          ) : null}
          <Text
            style={styles.link}
            onPress={() => router.replace("/orders")}
            accessibilityRole="button"
          >
            Voir mes commandes
          </Text>
        </View>
      </View>
    );
  }

  if (groups.length === 0) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Commander" />
        <EmptyState
          icon={ShieldCheck}
          title="Rien à commander"
          message="Les articles de votre panier ne peuvent pas encore être commandés."
          actionLabel="Retour au panier"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScreenHeader title="Commander" />
      <ScrollView
        contentContainerStyle={{
          padding: spacing.screen,
          gap: 18,
          paddingBottom: 170 + insets.bottom,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {!signedIn ? (
          <View style={styles.methodNote}>
            <TriangleAlert size={16} color={colors.cognac} strokeWidth={2} />
            <Text style={styles.methodNoteText}>
              Connectez-vous pour commander. Votre panier est gardé.{" "}
              <Text
                style={{ fontFamily: fonts.semibold, color: colors.cognac }}
                onPress={signIn}
                accessibilityRole="button"
              >
                Se connecter ›
              </Text>
            </Text>
          </View>
        ) : unverified ? (
          <View style={styles.methodNote}>
            <TriangleAlert size={16} color={colors.cognac} strokeWidth={2} />
            <Text style={styles.methodNoteText}>
              Vérifiez votre adresse e-mail pour pouvoir commander.{" "}
              <Text
                style={{ fontFamily: fonts.semibold, color: colors.cognac }}
                onPress={() => router.navigate("/account")}
                accessibilityRole="button"
              >
                Vérifier mon e-mail ›
              </Text>
            </Text>
          </View>
        ) : null}
        <Section title="Livraison">
          {prefilled ? (
            <Text style={styles.prefillHint}>
              Rempli avec vos informations. Vous pouvez les modifier.
            </Text>
          ) : null}
          <FormField
            label="Nom complet"
            required
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            textContentType="name"
            error={err("name")}
          />
          <FormField
            label="Téléphone"
            required
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="+225 07 00 00 00 00"
            hint="Le vendeur vous appelle pour la livraison."
            error={err("phone")}
          />
          <FormField
            label="Ville"
            required
            value={city}
            onChangeText={setCity}
            autoCapitalize="words"
            placeholder="Ex. Abidjan"
            error={err("city")}
            hint={
              !city.trim() && cityChoices.length
                ? "Choisissez votre ville pour voir les frais de livraison."
                : undefined
            }
          />
          {cityChoices.length ? (
            <View style={styles.cityChips}>
              {cityChoices.map((c) => {
                const on = city.trim().toLowerCase() === c.toLowerCase();
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCity(c)}
                    style={[styles.cityChip, on && styles.cityChipOn]}
                    accessibilityRole="button"
                    accessibilityLabel={`Livrer à ${c}`}
                  >
                    <Text
                      style={[
                        styles.cityChipText,
                        on && { color: colors.white },
                      ]}
                    >
                      {c}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <FormField
            label="Adresse ou repère"
            optional
            value={address}
            onChangeText={(t) => setAddress(t.slice(0, 160))}
            placeholder="Quartier, rue, à côté de…"
          />
          <FormField
            label="Message au vendeur"
            optional
            value={note}
            onChangeText={(t) => setNote(t.slice(0, 280))}
            placeholder="Ex. Livrer après 17 h"
            multiline
          />
        </Section>

        <Section title="Paiement">
          {canPayOnline ? (
            <>
              <Choice
                active={pref === "online"}
                onPress={() => setPayment("online")}
                icon={
                  <CreditCard
                    size={22}
                    color={colors.cognac}
                    strokeWidth={1.8}
                  />
                }
                title="Payer maintenant"
                sub={
                  service?.env === "test"
                    ? "Mobile Money, en mode test : aucun argent réel."
                    : `${payChannels.map((c) => c.label).join(", ")}, en toute sécurité.`
                }
              />
            </>
          ) : null}
          {offered.includes("cash_on_delivery") ? (
            <Choice
              active={pref === "cash_on_delivery"}
              onPress={() => setPayment("cash_on_delivery")}
              icon={
                <Banknote size={22} color={colors.cognac} strokeWidth={1.8} />
              }
              title="Espèces à la livraison"
              sub="Vous payez quand vous recevez votre commande."
            />
          ) : null}
          {offered.includes("mobile_money") ? (
            <Choice
              active={pref === "mobile_money"}
              onPress={() => setPayment("mobile_money")}
              icon={
                <Smartphone size={22} color={colors.cognac} strokeWidth={1.8} />
              }
              title="Mobile Money à la livraison"
              sub="Wave, Orange Money, MTN ou Moov, au moment de la livraison."
            />
          ) : null}
          {/* Boutiques qui n'acceptent pas le mode choisi : on dit lequel elles appliquent. */}
          {groups
            .filter((g) => methods[g.storeKey] && methods[g.storeKey] !== pref)
            .map((g) => (
              <View key={g.storeKey} style={styles.methodNote}>
                <TriangleAlert
                  size={16}
                  color={colors.cognac}
                  strokeWidth={2}
                />
                <Text style={styles.methodNoteText}>
                  <Text style={{ fontFamily: fonts.semibold }}>
                    {g.storeName}
                  </Text>
                  {methods[g.storeKey] === "online"
                    ? " demande le paiement avant la livraison : sa commande se paie maintenant."
                    : ` n’accepte pas le paiement en ligne : ${methods[g.storeKey] === "cash_on_delivery" ? "espèces" : "Mobile Money"} à la livraison.`}
                </Text>
              </View>
            ))}
          {blocked.map((g) => (
            <View
              key={g.storeKey}
              style={[styles.methodNote, styles.methodBlocked]}
            >
              <TriangleAlert size={16} color={colors.promo} strokeWidth={2} />
              <Text style={styles.methodNoteText}>
                <Text style={{ fontFamily: fonts.semibold }}>
                  {g.storeName}
                </Text>
                {
                  " accepte seulement le paiement en ligne, pas encore disponible pour cette commande. Retirez ses articles du panier pour commander le reste."
                }
              </Text>
            </View>
          ))}
          {anyOnline ? (
            <Animated.View entering={FadeIn} style={{ gap: 10 }}>
              <PayChannelPicker
                channels={payChannels}
                selected={payChannel}
                onSelect={setPayChannel}
              />
              {err("payChannel") ? (
                <Text style={styles.error}>{err("payChannel")}</Text>
              ) : null}
              <FormField
                label="Numéro qui paie"
                required
                value={payPhone}
                onChangeText={setPayPhone}
                keyboardType="phone-pad"
                placeholder={payCountry.example}
                prefix={
                  <Text style={styles.providerText}>{payCountry.dial}</Text>
                }
                hint="Le numéro du compte Mobile Money qui va payer."
                error={err("payPhone")}
              />
            </Animated.View>
          ) : null}
          {anyMobileMoney && (
            <Animated.View entering={FadeIn} style={{ gap: 6 }}>
              {pref !== "mobile_money" ? (
                <Text style={styles.subLabel}>
                  Service Mobile Money pour payer à la livraison
                </Text>
              ) : null}
              <PayChannelPicker
                channels={MOBILE_MONEY.map((m) => ({
                  ...m,
                  country: "",
                  payin: true,
                  payout: false,
                }))}
                selected={provider}
                onSelect={(id) => setProvider(id as MobileMoney)}
              />
            </Animated.View>
          )}
          {err("provider") ? (
            <Text style={styles.error}>{err("provider")}</Text>
          ) : null}
          <View style={styles.trust}>
            <ShieldCheck size={18} color={colors.success} strokeWidth={1.8} />
            <Text style={styles.trustText}>
              {anyOnline
                ? "L’argent payé maintenant est gardé par BoutiQ et versé au vendeur seulement quand vous touchez « J’ai reçu ma commande »."
                : "Vous ne payez rien maintenant. La vente est confirmée au vendeur quand vous touchez « J’ai reçu ma commande »."}
            </Text>
          </View>
        </Section>

        <Section title="Récapitulatif">
          {groups.map((g) => {
            const count = g.lines.reduce((n, l) => n + l.quantity, 0);
            const promo = applied[g.storeKey];
            return (
              <View key={g.storeKey} style={{ gap: 8 }}>
                <View style={styles.sumRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sumStore} numberOfLines={1}>
                      {g.storeName}
                    </Text>
                    <Text style={typography.caption}>
                      {count} article{count > 1 ? "s" : ""} · livré par la
                      boutique
                    </Text>
                    {methods[g.storeKey] ? (
                      <Text
                        style={[typography.caption, { color: colors.cognac }]}
                      >
                        {METHOD_LABEL[methods[g.storeKey]!]}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.sumPrice}>{formatFCFA(g.total)}</Text>
                </View>
                {!city.trim() &&
                cheapestZone(
                  g.lines.flatMap(
                    (l) => peekProduct(l.productId)?.deliveryZones ?? [],
                  ),
                ) ? (
                  <View style={styles.shipBox}>
                    <View
                      style={[
                        styles.sumRow,
                        { justifyContent: "space-between" },
                      ]}
                    >
                      <Text style={styles.shipLabel}>
                        Livraison selon votre ville
                      </Text>
                      <Text style={styles.shipPrice}>
                        dès{" "}
                        {formatFCFA(
                          cheapestZone(
                            g.lines.flatMap(
                              (l) =>
                                peekProduct(l.productId)?.deliveryZones ?? [],
                            ),
                          )!.price,
                        )}
                      </Text>
                    </View>
                  </View>
                ) : null}
                {deliveries[g.storeKey] ? (
                  <View style={styles.shipBox}>
                    <View
                      style={[
                        styles.sumRow,
                        { justifyContent: "space-between" },
                      ]}
                    >
                      <Text style={styles.shipLabel} numberOfLines={1}>
                        Livraison
                        {deliveries[g.storeKey]!.label
                          ? ` · ${deliveries[g.storeKey]!.label}`
                          : ""}
                      </Text>
                      <Text
                        style={[
                          styles.shipPrice,
                          deliveries[g.storeKey]!.price === 0 && {
                            color: colors.success,
                          },
                        ]}
                      >
                        {deliveries[g.storeKey]!.price == null
                          ? "À convenir"
                          : deliveries[g.storeKey]!.price === 0
                            ? "Gratuite"
                            : formatFCFA(deliveries[g.storeKey]!.price!)}
                      </Text>
                    </View>
                    {deliveries[g.storeKey]!.price != null &&
                    etaText(deliveries[g.storeKey]!.delay) ? (
                      <Text style={styles.shipEta}>
                        {etaText(deliveries[g.storeKey]!.delay)}
                      </Text>
                    ) : deliveries[g.storeKey]!.price == null ? (
                      <Text style={typography.caption}>
                        Ce vendeur ne livre pas encore à {city.trim()} : il vous
                        contactera.
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {promo ? (
                  <View style={styles.promoApplied}>
                    <View>
                      <TicketPercent
                        size={18}
                        color={colors.success}
                        strokeWidth={1.9}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.promoAppliedText}>
                        Code {promo.code} · −{promo.percent} %
                      </Text>
                      <Text
                        style={styles.promoRemove}
                        onPress={() => removeCode(g.storeKey)}
                        accessibilityRole="button"
                      >
                        Retirer
                      </Text>
                    </View>
                    <Text style={styles.promoAmount}>
                      − {formatFCFA(promo.discount)}
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.promoRow}>
                      <View style={styles.promoBox}>
                        <TicketPercent
                          size={17}
                          color={colors.textSecondary}
                          strokeWidth={1.8}
                        />
                        <TextInput
                          value={codeInputs[g.storeKey] ?? ""}
                          onChangeText={(t) =>
                            setCodeInputs((i) => ({
                              ...i,
                              [g.storeKey]: cleanPromoCode(t),
                            }))
                          }
                          onSubmitEditing={() =>
                            applyCode(
                              g.storeKey,
                              g.remoteId,
                              g.total,
                              codeInputs[g.storeKey] ?? "",
                            )
                          }
                          placeholder="Code promo"
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="characters"
                          autoCorrect={false}
                          returnKeyType="done"
                          accessibilityLabel={`Code promo pour ${g.storeName}`}
                          style={styles.promoInput}
                        />
                      </View>
                      <Pressable
                        onPress={() =>
                          applyCode(
                            g.storeKey,
                            g.remoteId,
                            g.total,
                            codeInputs[g.storeKey] ?? "",
                          )
                        }
                        disabled={
                          checking === g.storeKey ||
                          !(codeInputs[g.storeKey] ?? "").length
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Appliquer le code promo pour ${g.storeName}`}
                        style={({ pressed }) => [
                          styles.promoButton,
                          (pressed ||
                            checking === g.storeKey ||
                            !(codeInputs[g.storeKey] ?? "").length) && {
                            opacity: 0.5,
                          },
                        ]}
                      >
                        <Text style={styles.promoButtonText}>
                          {checking === g.storeKey ? "…" : "Appliquer"}
                        </Text>
                      </Pressable>
                    </View>
                    {codeErrors[g.storeKey] ? (
                      <Text style={styles.error}>{codeErrors[g.storeKey]}</Text>
                    ) : null}
                  </>
                )}
              </View>
            );
          })}
          {savings > 0 && groups.length > 1 && (
            <View style={[styles.sumRow, { justifyContent: "space-between" }]}>
              <Text style={styles.savingLabel}>Réduction</Text>
              <Text style={styles.savingValue}>− {formatFCFA(savings)}</Text>
            </View>
          )}
          {shipList.length ? (
            <>
              <View
                style={[
                  styles.sumRow,
                  { justifyContent: "space-between", marginTop: 4 },
                ]}
              >
                <Text style={typography.caption}>Articles</Text>
                <Text
                  style={[
                    typography.caption,
                    { fontFamily: fonts.semibold, color: colors.text },
                  ]}
                >
                  {formatFCFA(total)}
                </Text>
              </View>
              <View
                style={[styles.sumRow, { justifyContent: "space-between" }]}
              >
                <Text style={typography.caption}>
                  Livraison{shipCount > 1 ? ` (${shipCount} boutiques)` : ""}
                </Text>
                <Text
                  style={[
                    typography.caption,
                    { fontFamily: fonts.semibold, color: colors.text },
                  ]}
                >
                  {!shipKnown
                    ? "À convenir"
                    : shipTotal === 0
                      ? "Gratuite"
                      : formatFCFA(shipTotal)}
                  {shipKnown && shipUnknown ? " + à convenir" : ""}
                </Text>
              </View>
            </>
          ) : null}
          <View style={[styles.sumRow, styles.sumTotal]}>
            <Text style={typography.h3}>Total</Text>
            <Text style={[typography.price, { fontSize: 20 }]}>
              {formatFCFA(grand)}
            </Text>
          </View>
          {mixed ? (
            <View style={styles.splitBox}>
              <View
                style={[styles.sumRow, { justifyContent: "space-between" }]}
              >
                <Text style={styles.splitLabel}>À payer maintenant</Text>
                <Text style={styles.splitValue}>{formatFCFA(nowAmount)}</Text>
              </View>
              <View
                style={[styles.sumRow, { justifyContent: "space-between" }]}
              >
                <Text style={styles.splitLabel}>À payer à la livraison</Text>
                <Text style={styles.splitValue}>{formatFCFA(laterAmount)}</Text>
              </View>
            </View>
          ) : null}
          <Text style={typography.caption}>
            {!shipList.length
              ? cartZones.length && !city.trim()
                ? "Choisissez votre ville ci-dessus : la livraison s’ajoute au total."
                : "Frais de livraison éventuels à convenir avec le vendeur."
              : shipUnknown
                ? "Livraison incluse quand le vendeur livre à votre ville ; sinon, il vous contactera pour la convenir."
                : "Livraison incluse. Chaque boutique livre elle-même."}
          </Text>
        </Section>
      </ScrollView>

      <View
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}
      >
        {error || missing ? (
          <Animated.View
            entering={FadeIn}
            style={styles.errorBox}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <TriangleAlert size={16} color={colors.promo} strokeWidth={2} />
            <Text style={styles.errorText}>{error ?? missing}</Text>
          </Animated.View>
        ) : null}
        <PrimaryButton
          label={
            !signedIn
              ? "Se connecter pour commander"
              : busy
              ? "Envoi de la commande…"
              : mixed
                ? `Payer ${formatFCFA(nowAmount)} et commander`
                : anyOnline
                  ? `Payer ${formatFCFA(grand)}`
                  : `Confirmer la commande · ${formatFCFA(grand)}`
          }
          onPress={signedIn ? confirm : signIn}
          disabled={busy}
          variant="caramel"
          style={{ height: 58 }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const METHOD_LABEL: Record<PaymentMethod, string> = {
  online: "Payé maintenant (Mobile Money)",
  cash_on_delivery: "Espèces à la livraison",
  mobile_money: "Mobile Money à la livraison",
};

/** Message d'erreur du paiement en ligne, en rappelant que les commandes payées à la livraison sont parties. */
function withLater(msg: string, later: number) {
  if (!later) return msg;
  return later > 1
    ? `${msg} Vos ${later} commandes à payer à la livraison sont bien envoyées.`
    : `${msg} Votre commande à payer à la livraison est bien envoyée.`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Choice({
  active,
  onPress,
  icon,
  title,
  sub,
}: {
  active: boolean;
  onPress: () => void;
  icon: ReactNode;
  title: string;
  sub: string;
}) {
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      style={[styles.choice, active && styles.choiceActive]}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
    >
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={typography.caption}>{sub}</Text>
      </View>
      <View style={[styles.radio, active && styles.radioOn]}>
        {active && <View style={styles.radioDot} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  methodNote: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.tint,
  },
  methodBlocked: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.promo,
  },
  methodNoteText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  subLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  splitBox: {
    gap: 6,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.tint,
  },
  splitLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  splitValue: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  saveCard: {
    alignSelf: "stretch",
    gap: 10,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  saveTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  saveText: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  savedText: {
    alignSelf: "stretch",
    textAlign: "center",
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.success,
  },
  cityChips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: -6 },
  cityChip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  cityChipOn: {
    backgroundColor: colors.buttonPrimary,
    borderColor: colors.buttonPrimary,
  },
  cityChipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  shipBox: {
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  shipLabel: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  shipPrice: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  shipEta: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: colors.success,
  },
  prefillHint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: -6,
  },
  screen: { flex: 1, backgroundColor: colors.background },
  section: {
    gap: 14,
    padding: 16,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadows.soft,
  },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  choiceActive: { borderColor: colors.text, borderWidth: 2 },
  choiceTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.sand,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: colors.text },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.text,
  },
  providerText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  trust: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.successBg,
  },
  trustText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.successText,
  },
  sumRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  sumStore: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  sumPrice: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  promoRow: { flexDirection: "row", gap: 8 },
  promoBox: {
    flex: 1,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  promoInput: {
    flex: 1,
    height: 44,
    fontFamily: fonts.semibold,
    fontSize: 15,
    letterSpacing: 0.5,
    color: colors.text,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  promoButton: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radii.md,
    backgroundColor: colors.buttonPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  promoButtonText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.white,
  },
  promoApplied: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: radii.md,
    backgroundColor: colors.successBg,
  },
  promoAppliedText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.successText,
  },
  promoRemove: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.successText,
    textDecorationLine: "underline",
    marginTop: 1,
  },
  promoAmount: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.successText,
  },
  savingLabel: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    color: colors.successText,
  },
  savingValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.successText,
  },
  sumTotal: {
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    justifyContent: "space-between",
  },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.promo },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 10,
    paddingHorizontal: spacing.screen,
    paddingTop: 12,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  errorBox: { flexDirection: "row", gap: 8, alignItems: "center" },
  errorText: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 13.5,
    color: colors.promo,
  },
  done: {
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.screen + 4,
  },
  doneIcon: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: colors.successBg,
    alignItems: "center",
    justifyContent: "center",
  },
  doneTitle: {
    fontFamily: fonts.bold,
    fontSize: 26,
    color: colors.text,
    textAlign: "center",
  },
  doneText: {
    fontFamily: fonts.regular,
    fontSize: 15.5,
    lineHeight: 22,
    color: colors.textSoft,
    textAlign: "center",
  },
  link: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.cognac,
    textAlign: "center",
    paddingVertical: 8,
  },
});
