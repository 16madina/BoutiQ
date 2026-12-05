import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
  DMSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/dm-sans';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display';
import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { pullProfile } from '@/api/account';
import { syncRemoteCatalog } from '@/api/remoteCatalog';
import { useBlocks } from '@/api/safety';
import { pullShopData, startShopSync } from '@/api/shopSync';
import { colors, isDark } from '@/theme';
import { isPhonePreview, PREVIEW_INSETS } from '@/utils/devicePreview';
import { useShop } from '@/store/useShop';
import { restoreAccountSession } from '@/api/authAccount';
import { retryPendingStoreSync } from '@/api/sellerSync';
import { AnimatedSplash } from '@/components/AnimatedSplash';
import { AppLock } from '@/components/AppLock';
import { needsOnboarding, refreshAccountStatus } from '@/api/accountStatus';
import { useAuth } from '@/store/useAuth';
import { startPush } from '@/lib/push';

SplashScreen.preventAutoHideAsync().catch(() => {});
SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    DMSans_800ExtraBold,
    PlayfairDisplay_700Bold,
  });

  useEffect(() => {
    if (loaded || fontError) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, fontError]);

  // Catalogue réel (Supabase) chargé en arrière-plan.
  useEffect(() => {
    // Favoris, abonnements et profil du compte : relus une fois les boutiques connues.
    syncRemoteCatalog().then(() => {
      // Anciens produits de démonstration restés dans le panier ou les favoris de cet appareil.
      useShop.getState().purgeDemo();
      pullShopData().catch(() => {});
      pullProfile().catch(() => {});
      // Comptes et boutiques bloqués : cachés de l'accueil et de la recherche.
      useBlocks.getState().refresh().catch(() => {});
    });
    startShopSync();
    // Compte confirmé hors de l'app (lien reçu par e-mail) : la connexion est retrouvée au démarrage.
    // Lien « Mot de passe oublié » renvoyé sur la page d'accueil du site (adresse de retour non autorisée) :
    // on rejoint la page « Nouveau mot de passe » avec les jetons.
    if (Platform.OS === 'web' && /type=recovery/.test(window.location.hash) && window.location.pathname !== '/nouveau-mot-de-passe') {
      window.location.replace(`/nouveau-mot-de-passe${window.location.hash}`);
    }
    // Puis : boutique ou modifications restées sur le téléphone faute de réseau, renvoyées (aussi au retour dans l'app).
    restoreAccountSession()
      .catch(() => {})
      .then(() => retryPendingStoreSync());
    AppState.addEventListener('change', (state) => {
      if (state === 'active') retryPendingStoreSync().catch(() => {});
    });
    // Notifications push : ce téléphone est enregistré pour recevoir « Nouvelle commande ».
    startPush();
  }, []);

  if (!loaded && !fontError) return null;

  const app = (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="product/[id]" />
        <Stack.Screen name="store/[id]" />
        <Stack.Screen name="category/[id]" options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="search" options={{ animation: 'fade' }} />
        <Stack.Screen name="cart" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="favorites" />
        {/* Module vendeur */}
        {/* Plein écran fixe : ne se glisse pas vers le bas au doigt (on ferme avec la croix). */}
        <Stack.Screen name="auth" options={{ presentation: 'fullScreenModal', gestureEnabled: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="open-store" />
        <Stack.Screen name="seller" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="product-editor" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="customize" options={{ gestureEnabled: false }} />
        <Stack.Screen name="checkout" />
        <Stack.Screen name="order/[id]" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="verification" />
        <Stack.Screen name="moderation" />
        <Stack.Screen name="promo-codes" />
        <Stack.Screen name="ads" />
        <Stack.Screen name="wallet" />
        <Stack.Screen name="seller-dashboard" />
        <Stack.Screen name="payment-return" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth-callback" options={{ animation: 'fade' }} />
        <Stack.Screen name="inscription" options={{ gestureEnabled: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="verifier-email" options={{ animation: 'fade' }} />
        <Stack.Screen name="nouveau-mot-de-passe" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="moderation-ads" />
        <Stack.Screen name="admin/index" />
        <Stack.Screen name="admin/users" />
        <Stack.Screen name="admin/push" />
        <Stack.Screen name="admin/payments" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="legal/[doc]" />
        <Stack.Screen
          name="select"
          options={{
            presentation: 'formSheet',
            sheetAllowedDetents: [0.55, 0.92],
            sheetGrabberVisible: true,
            sheetCornerRadius: 28,
            contentStyle: { backgroundColor: colors.surface },
          }}
        />
        <Stack.Screen
          name="filters"
          options={{
            presentation: 'formSheet',
            sheetAllowedDetents: [0.62, 0.95],
            sheetGrabberVisible: true,
            sheetCornerRadius: 28,
            contentStyle: { backgroundColor: colors.surface },
          }}
        />
      </Stack>
      <SignupGate />
      {/* Verrouillage par Face ID / empreinte, quand il est activé dans les Paramètres. */}
      <AppLock />
      {/* Animation du logo à l'ouverture, par-dessus l'application déjà prête. */}
      <AnimatedSplash />
    </GestureHandlerRootView>
  );

  // Aperçu téléphone (navigateur, développement) : zones de sécurité d'un iPhone.
  return isPhonePreview ? <SafeAreaInsetsContext.Provider value={PREVIEW_INSETS}>{app}</SafeAreaInsetsContext.Provider> : app;
}

/**
 * Après une connexion : relit l'état du compte et ouvre le formulaire d'inscription s'il n'a pas été
 * rempli (nouveau compte par e-mail, ou Google / Apple sans téléphone ni pays).
 */
function SignupGate() {
  const userId = useAuth((s) => s.session?.userId);
  const pathname = usePathname();
  useEffect(() => {
    if (!userId) {
      refreshAccountStatus().catch(() => {});
      return;
    }
    refreshAccountStatus()
      .then((status) => {
        if (needsOnboarding(status) && !['/inscription', '/verifier-email', '/auth-callback', '/nouveau-mot-de-passe'].includes(pathname)) {
          router.push('/inscription');
        }
      })
      .catch(() => {});
    // Une fois par connexion (pas à chaque changement d'écran).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  return null;
}
