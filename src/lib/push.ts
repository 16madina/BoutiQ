import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { useSettings } from '@/store/useSettings';

/**
 * Notifications push : « Vous avez reçu une commande… », « Retrait envoyé »…
 * Le serveur les envoie à chaque nouvelle notification du compte (table notifications),
 * vers les téléphones enregistrés ici. Rien ne part si l'utilisateur a coupé les notifications.
 */
const native = Platform.OS !== 'web';
let current: string | null = null;
let started = false;
let asking = false;

type NotificationsModule = typeof import('expo-notifications');
function mod(): NotificationsModule | null {
  if (!native) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as NotificationsModule;
  } catch {
    return null;
  }
}

/** Identifiant EAS du projet : nécessaire pour obtenir un jeton push Expo. */
function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
}

/** Enregistre (ou retire) ce téléphone selon le réglage et la connexion. Sans erreur visible. */
export async function syncPushToken() {
  const N = mod();
  if (!N || !supabase) return;
  try {
    const { data } = await supabase.auth.getSession();
    const wanted = useSettings.getState().notifications && !!data.session;
    if (!wanted) {
      if (current && data.session) await supabase.rpc('unregister_push_token', { p_token: current });
      current = null;
      return;
    }
    const { status } = await N.getPermissionsAsync();
    const id = projectId();
    if (status !== 'granted' || !id) return;
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('default', { name: 'BoutiQ', importance: N.AndroidImportance.HIGH });
    }
    const token = (await N.getExpoPushTokenAsync({ projectId: id })).data;
    if (!token || token === current) return;
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
    if (!error) current = token;
  } catch {
    // Simulateur, pas de réseau… on réessaiera au prochain démarrage.
  }
}

/**
 * Après la connexion, une seule fois par téléphone : on demande l'autorisation des notifications
 * (sinon personne ne les active et les vendeurs ne sont pas prévenus de leurs commandes).
 * Si l'utilisateur accepte, les notifications sont activées ; il peut les couper dans Paramètres.
 */
async function askOnce() {
  const N = mod();
  if (!N || !supabase) return;
  const settings = useSettings.getState();
  if (asking || settings.pushAsked || settings.notifications) return;
  asking = true;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    let { status, canAskAgain } = await N.getPermissionsAsync();
    if (status !== 'granted' && canAskAgain) ({ status } = await N.requestPermissionsAsync());
    useSettings.getState().set({ pushAsked: true, ...(status === 'granted' ? { notifications: true } : {}) });
  } catch {
    // Pas de demande possible (simulateur…) : on réessaiera au prochain démarrage.
  } finally {
    asking = false;
  }
}

/** Attend que les réglages gardés sur le téléphone soient relus, puis laisse l'écran de connexion se fermer. */
function askAfterSignIn() {
  const go = () => setTimeout(askOnce, 1500);
  if (useSettings.persist.hasHydrated()) go();
  else useSettings.persist.onFinishHydration(go);
}

type PushData = { kind?: string; order_id?: string; product_id?: string };

function openFromPush(data: PushData | undefined) {
  if (!data) return;
  if (data.kind === 'payout_paid' || data.kind === 'payout_failed') router.push('/wallet');
  else if (data.kind === 'store_verified' || data.kind === 'store_rejected') router.push('/verification');
  else if (data.kind === 'ad_active' || data.kind === 'ad_rejected') router.push('/ads');
  else if (data.order_id) router.push({ pathname: '/order/[id]', params: { id: data.order_id } });
  else if (data.product_id) router.push({ pathname: '/product/[id]', params: { id: data.product_id } });
  else router.push('/notifications');
}

/** À appeler une fois au démarrage de l'application. */
export function startPush() {
  const N = mod();
  if (!N || !supabase || started) return;
  started = true;

  // Application ouverte : la notification s'affiche quand même en bannière.
  N.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });

  // Toucher la notification ouvre la commande (ou le portefeuille).
  N.addNotificationResponseReceivedListener((r) => openFromPush(r.notification.request.content.data as PushData));
  N.getLastNotificationResponseAsync()
    .then((r) => r && setTimeout(() => openFromPush(r.notification.request.content.data as PushData), 600))
    .catch(() => {});

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') syncPushToken();
    if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) askAfterSignIn();
  });
  useSettings.subscribe((s, prev) => {
    if (s.notifications !== prev.notifications) syncPushToken();
  });
}
