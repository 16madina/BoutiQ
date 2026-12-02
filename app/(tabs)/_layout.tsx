import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';

import { useMessages } from '@/api/messages';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import { useAuth } from '@/store/useAuth';
import { colors } from '@/theme';

export default function TabsLayout() {
  // Messages non lus : pastille sur l'onglet, relue chaque minute.
  const unread = useMessages((s) => s.unread);
  const signedIn = useAuth((s) => !!s.session);
  useEffect(() => {
    const refresh = useMessages.getState().refresh;
    refresh();
    const timer = setInterval(refresh, 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <Tabs
      tabBar={(props) =>
        // Profil sans compte = page de connexion plein écran : pas de barre d'onglets par-dessus.
        !signedIn && props.state.routes[props.state.index]?.name === 'account' ? null : (
          <FloatingTabBar {...props} badges={{ messages: unread }} />
        )
      }
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        animation: 'shift',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Accueil' }} />
      <Tabs.Screen name="categories" options={{ title: 'Catégories' }} />
      <Tabs.Screen name="orders" options={{ title: 'Commandes' }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
      <Tabs.Screen name="account" options={{ title: 'Profil' }} />
    </Tabs>
  );
}
