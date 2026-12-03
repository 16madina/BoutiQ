import { create } from "zustand";

import { supabase } from "@/lib/supabase";
import { useProfile } from "@/store/useProfile";
import { useSeller } from "@/store/useSeller";

/**
 * État du compte connecté :
 * - e-mail vérifié (lien BoutiQ reçu par e-mail, ou compte Google / Apple, ou SMS) — sans cela, ni achat ni vente ;
 * - formulaire d'inscription rempli (prénom, nom, pays, téléphone, boutique).
 * Le serveur en est la source (account_status) ; il bloque aussi lui-même commandes et boutiques non vérifiées.
 */
export interface AccountStatus {
  emailVerified: boolean;
  email?: string;
  onboarded: boolean;
  firstName?: string;
  lastName?: string;
  country?: string;
  hasStore?: boolean;
  plannedStoreName?: string;
}

interface State {
  status: AccountStatus | null;
  loading: boolean;
  set: (status: AccountStatus | null) => void;
}

export const useAccountStatus = create<State>()((set) => ({
  status: null,
  loading: false,
  set: (status) => set({ status }),
}));

type Raw = {
  email_verified?: boolean;
  email?: string | null;
  onboarded?: boolean;
  first_name?: string | null;
  last_name?: string | null;
  country?: string | null;
  has_store?: boolean | null;
  planned_store_name?: string | null;
};

/** Relit l'état du compte (après connexion, au retour sur le Profil, après la vérification). */
export async function refreshAccountStatus(): Promise<AccountStatus | null> {
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getSession();
  const user = auth.session?.user;
  if (!user || user.is_anonymous) {
    useAccountStatus.getState().set(null);
    return null;
  }
  useAccountStatus.setState({ loading: true });
  try {
    const { data, error } = await supabase.rpc("account_status");
    if (error || !data) return useAccountStatus.getState().status;
    const r = data as Raw;
    const status: AccountStatus = {
      emailVerified: !!r.email_verified,
      email: r.email ?? undefined,
      onboarded: !!r.onboarded,
      firstName: r.first_name ?? undefined,
      lastName: r.last_name ?? undefined,
      country: r.country ?? undefined,
      hasStore: r.has_store ?? undefined,
      plannedStoreName: r.planned_store_name ?? undefined,
    };
    useAccountStatus.getState().set(status);
    // Boutique annoncée à l'inscription : son nom attend dans « Ouvrir ma boutique » (sur chaque téléphone).
    const seller = useSeller.getState();
    if (status.plannedStoreName && !seller.store && !seller.draft.name)
      seller.updateDraft({ name: status.plannedStoreName });
    return status;
  } finally {
    useAccountStatus.setState({ loading: false });
  }
}

/**
 * Faut-il montrer le formulaire d'inscription ? Oui tant qu'il n'a pas été rempli et qu'il manque
 * une information (inscription par e-mail : toujours ; Google / Apple : téléphone ou pays manquant).
 */
export function needsOnboarding(s: AccountStatus | null) {
  if (!s || s.onboarded) return false;
  const p = useProfile.getState();
  return !s.firstName || !s.lastName || !s.country || !p.phone.trim();
}

export interface SignupForm {
  firstName: string;
  lastName: string;
  country: string;
  phone: string;
  hasStore: boolean;
  storeName?: string;
}

/** Enregistre le formulaire d'inscription. Le nom de la boutique prépare « Ouvrir ma boutique ». */
export async function saveSignupForm(f: SignupForm) {
  if (!supabase) throw new Error("Connexion indisponible.");
  const { data: auth } = await supabase.auth.getSession();
  const user = auth.session?.user;
  if (!user || user.is_anonymous) throw new Error("Connectez-vous d’abord.");
  const fullName = `${f.firstName.trim()} ${f.lastName.trim()}`
    .trim()
    .slice(0, 80);
  const storeName = f.hasStore ? (f.storeName ?? "").trim().slice(0, 60) : "";
  const { error } = await supabase
    .from("profiles")
    .update({
      first_name: f.firstName.trim().slice(0, 40),
      last_name: f.lastName.trim().slice(0, 40),
      full_name: fullName,
      country: f.country,
      phone: f.phone.trim(),
      has_store: f.hasStore,
      planned_store_name: storeName || null,
      onboarded_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error)
    throw new Error(
      "Enregistrement impossible. Vérifiez votre connexion et réessayez.",
    );
  useProfile.getState().update({ fullName, phone: f.phone.trim() });
  // Boutique annoncée : son nom attend dans « Ouvrir ma boutique » (rien n'est créé tant qu'elle n'est pas terminée).
  const seller = useSeller.getState();
  if (storeName && !seller.store && !seller.draft.name)
    seller.updateDraft({ name: storeName });
  await refreshAccountStatus();
}

const SEND_ERRORS: Record<string, string> = {
  too_soon:
    "Un e-mail vient d’être envoyé. Patientez une minute avant d’en demander un autre.",
  too_many: "Trop d’e-mails envoyés aujourd’hui. Réessayez demain.",
  email_not_configured:
    "L’envoi des e-mails n’est pas encore activé. Réessayez plus tard.",
  no_email: "Ce compte n’a pas d’adresse e-mail.",
  unauthorized: "Connectez-vous d’abord.",
};

/** « Vérifier mon e-mail » : envoie le lien de vérification à l'adresse du compte. */
export async function sendVerificationEmail(): Promise<{
  already?: boolean;
  email?: string;
}> {
  if (!supabase) throw new Error("Connexion indisponible.");
  const { data, error } = await supabase.functions.invoke(
    "send-verification-email",
    { body: {} },
  );
  let payload = data as {
    ok?: boolean;
    already?: boolean;
    email?: string;
    error?: string;
  } | null;
  if (error) {
    const context = (error as { context?: Response }).context;
    payload =
      context && typeof context.json === "function"
        ? await context.json().catch(() => null)
        : null;
  }
  if (!payload?.ok) {
    throw new Error(
      SEND_ERRORS[payload?.error ?? ""] ??
        "Envoi impossible. Vérifiez votre connexion et réessayez.",
    );
  }
  if (payload.already) await refreshAccountStatus();
  return { already: payload.already, email: payload.email };
}

/** Lien reçu par e-mail : valide le jeton. */
export async function verifyEmailToken(
  token: string,
): Promise<{ ok: boolean; reason?: string; email?: string }> {
  if (!supabase) return { ok: false, reason: "offline" };
  const { data, error } = await supabase.rpc("verify_email", {
    p_token: token,
  });
  if (error || !data) return { ok: false, reason: "offline" };
  const r = data as { ok: boolean; reason?: string; email?: string };
  if (r.ok) refreshAccountStatus().catch(() => {});
  return r;
}
