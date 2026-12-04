import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { supabase, supabaseEnabled } from '@/lib/supabase';
import { deviceStorage } from '@/store/persist';

/**
 * Connexion au compte.
 * - Par e-mail et mot de passe : voir src/api/authAccount.ts (toujours disponible).
 * - Par SMS (code à 6 chiffres), ci-dessous :
 *
 * - Mode réel (EXPO_PUBLIC_SMS_AUTH=1 dans .env.local, fournisseur SMS configuré dans
 *   Supabase → Authentication → Phone) : le numéro est RATTACHÉ au compte déjà utilisé
 *   sur l'appareil (boutique, commandes, favoris conservés) via updateUser + vérification.
 * - Mode démo (par défaut) : aucun SMS n'est envoyé, le code est DEMO_OTP_CODE.
 */
export const AUTH_DEMO_MODE = !(supabaseEnabled && process.env.EXPO_PUBLIC_SMS_AUTH === '1');
export const DEMO_OTP_CODE = '123456';

/** Connexion par SMS proposée à l'écran : fournisseur configuré, ou app lancée sans Supabase (démo). */
export const SMS_AUTH_AVAILABLE = !supabaseEnabled || process.env.EXPO_PUBLIC_SMS_AUTH === '1';

export interface Session {
  userId: string;
  /** Renseigné pour une connexion par SMS. */
  phone?: string;
  /** Renseigné pour une connexion par e-mail. */
  email?: string;
  signedInAt: string;
}

interface AuthState {
  session: Session | null;
  /** Vrai quand l'appareil a été déconnecté parce que la session en ligne n'existait plus. */
  expired: boolean;
  /** Lève une erreur avec un message simple si l'envoi échoue. */
  requestOtp: (phone: string) => Promise<void>;
  verifyOtp: (phone: string, code: string) => Promise<boolean>;
  setSession: (session: Session | null) => void;
  signOut: () => void;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const e164 = (phone: string) => phone.replace(/[^\d+]/g, '');
/** Rattachement du numéro à un compte existant (anonyme) plutôt que nouvelle connexion. */
let linking = false;

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      session: null,
      expired: false,
      requestOtp: async (phone) => {
        if (AUTH_DEMO_MODE || !supabase) {
          await wait(700);
          return;
        }
        const { data } = await supabase.auth.getSession();
        linking = !!data.session?.user.is_anonymous;
        const { error } = linking
          ? await supabase.auth.updateUser({ phone: e164(phone) })
          : await supabase.auth.signInWithOtp({ phone: e164(phone) });
        if (error) throw new Error('Impossible d’envoyer le SMS. Vérifiez le numéro et réessayez.');
      },
      verifyOtp: async (phone, code) => {
        if (AUTH_DEMO_MODE || !supabase) {
          await wait(600);
          if (code !== DEMO_OTP_CODE) return false;
          set({ session: { userId: `user_${phone.replace(/\D/g, '')}`, phone, signedInAt: new Date().toISOString() } });
          return true;
        }
        const { data, error } = await supabase.auth.verifyOtp({ phone: e164(phone), token: code, type: linking ? 'phone_change' : 'sms' });
        if (error || !data.user) return false;
        set({ session: { userId: data.user.id, phone, signedInAt: new Date().toISOString() }, expired: false });
        return true;
      },
      setSession: (session) => set(session ? { session, expired: false } : { session }),
      // Session locale seulement ; la vraie déconnexion d'un compte est dans src/api/authAccount.ts.
      signOut: () => set({ session: null }),
    }),
    { name: 'mymarket-auth', storage: deviceStorage },
  ),
);

/** Attend que la session enregistrée sur l'appareil soit relue (stockage asynchrone sur téléphone). */
export function authHydrated(): Promise<void> {
  if (useAuth.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = useAuth.persist.onFinishHydration(() => {
      stop();
      resolve();
    });
  });
}

/** Tous les pays du monde (indicatifs) : voir src/data/countries.ts. */
export { COUNTRIES } from '@/data/countries';
export type CountryCode = string;
