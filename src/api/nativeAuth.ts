/**
 * Connexion « native » avec Google et Apple : la fenêtre officielle du téléphone (ou le bouton
 * officiel Google sur le site) affiche « BoutiQ », sans page web ni adresse Supabase.
 *
 * Principe : Google / Apple donnent un jeton d'identité, Supabase le vérifie (signInWithIdToken).
 * Compte anonyme déjà utilisé sur l'appareil (panier, boutique…) : on y RATTACHE l'identité
 * (linkIdentity) ; si ce compte Google/Apple existe déjà, on s'y connecte simplement.
 *
 * Dans Expo Go (tests), ces fenêtres natives n'existent pas : on garde la connexion par navigateur.
 */
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";

import {
  afterSignIn,
  savePending,
  signInWithProvider,
  type SocialProvider,
} from "@/api/socialAuth";
import { supabase } from "@/lib/supabase";

/** Identifiants Google publics (Google Cloud, projet BoutiQ). */
export const GOOGLE_WEB_CLIENT_ID =
  "1003190169676-8jcir80711apvsbrr6113t4i8ci199sj.apps.googleusercontent.com";
export const GOOGLE_IOS_CLIENT_ID =
  "1003190169676-2od70400ijj7sd522he2lvb8jvqvitll.apps.googleusercontent.com";

const IN_EXPO_GO = Constants.executionEnvironment === "storeClient";

/** Vrai si la fenêtre native est disponible pour ce fournisseur sur cet appareil. */
export function hasNativeSignIn(provider: SocialProvider) {
  if (Platform.OS === "web" || IN_EXPO_GO) return false;
  return provider === "google" || Platform.OS === "ios";
}

/** Nonce : valeur au hasard ; Google/Apple reçoivent son empreinte, Supabase la valeur d'origine. */
export async function makeNonce() {
  const raw = Crypto.randomUUID() + Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    raw,
  );
  return { raw, hashed };
}

/** Donne le jeton à Supabase : rattachement au compte anonyme, sinon connexion simple. */
export async function finishWithIdToken(
  provider: SocialProvider,
  token: string,
  nonce: string | undefined,
  consent: boolean,
) {
  if (!supabase) throw new Error("Connexion indisponible.");
  const credentials = { provider, token, ...(nonce ? { nonce } : {}) };
  const { data: current } = await supabase.auth.getSession();
  if (current.session?.user.is_anonymous) {
    const { error: linkError } = await supabase.auth.linkIdentity(credentials);
    if (!linkError) {
      await afterSignIn(consent);
      return;
    }
    // Autre erreur que « ce compte Google/Apple existe déjà » : on s'arrête là.
    if (!/already|exists/i.test(`${linkError.code ?? ""} ${linkError.message}`))
      throw new Error(friendly(linkError.message));
  }
  // Compte Google/Apple déjà connu (ou pas de compte anonyme) : connexion simple.
  const { error } = await supabase.auth.signInWithIdToken(credentials);
  if (error) throw new Error(friendly(error.message));
  await afterSignIn(consent);
}

/** Apple sur iPhone : fenêtre officielle Apple (Face ID). */
async function appleNative(consent: boolean) {
  const Apple = await import("expo-apple-authentication");
  const { raw, hashed } = await makeNonce();
  let credential;
  try {
    credential = await Apple.signInAsync({
      requestedScopes: [
        Apple.AppleAuthenticationScope.FULL_NAME,
        Apple.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashed,
    });
  } catch (e) {
    if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") return false;
    throw new Error("La connexion avec Apple n’a pas abouti. Réessayez.");
  }
  if (!credential.identityToken)
    throw new Error("La connexion avec Apple n’a pas abouti. Réessayez.");
  await finishWithIdToken("apple", credential.identityToken, raw, consent);
  // Apple ne donne le nom qu'à la toute première connexion : on le garde.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName]
    .filter(Boolean)
    .join(" ");
  if (name && supabase)
    await supabase.auth
      .updateUser({ data: { full_name: name } })
      .catch(() => {});
  return true;
}

/**
 * Suppression du compte (règle App Store 5.1.1(v)) : l'accès donné à BoutiQ chez Apple est révoqué.
 * Apple redemande Face ID pour fournir un code d'autorisation frais, que le serveur échange puis révoque.
 * Sans fenêtre Apple native (site, Android, Expo Go), rien n'est fait. Lève une erreur si la personne annule.
 */
export async function revokeAppleAccess() {
  if (!supabase || !hasNativeSignIn("apple")) return;
  const { data } = await supabase.auth.getUser();
  if (!data.user?.identities?.some((i) => i.provider === "apple")) return;
  const Apple = await import("expo-apple-authentication");
  let code: string | null = null;
  try {
    const credential = await Apple.signInAsync({ requestedScopes: [] });
    code = credential.authorizationCode;
  } catch (e) {
    if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED")
      throw new Error("Confirmez avec Apple pour supprimer votre compte.");
    throw new Error("Apple n’a pas répondu. Réessayez dans un instant.");
  }
  if (!code) return;
  const { error } = await supabase.functions.invoke("apple-revoke", { body: { code } });
  // Le compte est supprimé même si Apple ne répond pas : la personne peut aussi retirer BoutiQ
  // dans Réglages → identifiant Apple → Se connecter avec Apple.
  if (error) console.warn("apple-revoke", error.message);
}

/** Google sur téléphone : liste des comptes Google de l'appareil. */
async function googleNative(consent: boolean) {
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } =
    await import("@react-native-google-signin/google-signin");
  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID,
  });
  try {
    if (Platform.OS === "android")
      await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });
    // Toujours proposer le choix du compte.
    await GoogleSignin.signOut().catch(() => {});
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return false;
    const token = res.data.idToken;
    if (!token) throw new Error("missing token");
    await finishWithIdToken("google", token, undefined, consent);
    return true;
  } catch (e) {
    if (
      isErrorWithCode(e) &&
      (e.code === statusCodes.SIGN_IN_CANCELLED ||
        e.code === statusCodes.IN_PROGRESS)
    )
      return false;
    if (
      e instanceof Error &&
      e.message &&
      !/missing token/.test(e.message) &&
      !isErrorWithCode(e)
    )
      throw e;
    throw new Error("La connexion avec Google n’a pas abouti. Réessayez.");
  }
}

/**
 * Bouton « Continuer avec Google / Apple » sur téléphone. Renvoie vrai si la personne est connectée.
 * (Sur le site, Google passe par le bouton officiel ; Apple et Expo Go par le navigateur.)
 */
/**
 * Google sur le site : page Google « Choisir un compte » (toujours proposée), au nom de boutiq.pro,
 * puis retour sur boutiq.pro/auth-callback avec le jeton, vérifié par Supabase.
 */
async function googleWeb(opts: { consent: boolean; next?: string }) {
  const { raw, hashed } = await makeNonce();
  savePending({ provider: "google", consent: opts.consent, next: opts.next, nonce: raw });
  const q = new URLSearchParams({
    client_id: GOOGLE_WEB_CLIENT_ID,
    redirect_uri: `${window.location.origin}/auth-callback`,
    response_type: "id_token",
    scope: "openid email profile",
    nonce: hashed,
    prompt: "select_account",
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`);
  return false;
}

export async function continueWith(
  provider: SocialProvider,
  opts: { consent: boolean; next?: string },
) {
  if (Platform.OS === "web" && provider === "google") return googleWeb(opts);
  if (!hasNativeSignIn(provider)) return signInWithProvider(provider, opts);
  return provider === "apple"
    ? appleNative(opts.consent)
    : googleNative(opts.consent);
}

function friendly(raw: string) {
  if (/nonce/i.test(raw))
    return "Connexion Google pas encore prête sur cet appareil. Utilisez votre e-mail pour le moment.";
  if (/provider is not enabled|unsupported provider/i.test(raw))
    return "Cette connexion n’est pas encore activée. Utilisez votre e-mail pour le moment.";
  if (/audience|client/i.test(raw))
    return "Connexion indisponible sur cette version de l’app. Utilisez votre e-mail pour le moment.";
  return "La connexion n’a pas abouti. Réessayez.";
}
