import * as Linking from 'expo-linking';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { alreadyExists, finishFromUrl, signInWithProvider, takePending } from '@/api/socialAuth';
import { PrimaryButton } from '@/components/PrimaryButton';
import { colors, fonts, spacing } from '@/theme';

/**
 * Retour de Google / Apple : termine la connexion puis renvoie là où la personne était.
 * Sur le site, c'est boutiq.pro/auth-callback ; sur téléphone, boutiq://auth-callback (secours,
 * la fenêtre de connexion renvoie normalement directement à l'écran Connexion).
 */
export default function AuthCallback() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let done = false;
    (async () => {
      const url = Platform.OS === 'web' ? window.location.href : ((await Linking.getInitialURL()) ?? '');
      const pending = takePending();
      try {
        // Compte Google/Apple déjà existant : connexion simple (le site repart chez Google/Apple).
        if (pending && alreadyExists(url)) {
          await signInWithProvider(pending.provider, { consent: pending.consent, next: pending.next, forceSignIn: true });
          return;
        }
        const ok = await finishFromUrl(url, !!pending?.consent);
        if (done) return;
        if (!ok) throw new Error('La connexion n’a pas abouti. Réessayez.');
        router.replace(((pending?.next as Href) ?? '/account') as Href);
      } catch (e) {
        if (!done) setError((e as Error).message);
      }
    })();
    return () => {
      done = true;
    };
  }, []);

  return (
    <View style={styles.screen}>
      {error ? (
        <View style={{ gap: spacing.lg, alignItems: 'center' }}>
          <Text style={styles.title}>Connexion interrompue</Text>
          <Text style={styles.text}>{error}</Text>
          <PrimaryButton label="Revenir à la connexion" onPress={() => router.replace('/auth')} />
        </View>
      ) : (
        <View style={{ gap: spacing.md, alignItems: 'center' }}>
          <ActivityIndicator color={colors.cognac} />
          <Text style={styles.text}>Connexion en cours…</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.screen + 8, backgroundColor: colors.background },
  title: { fontFamily: fonts.bold, fontSize: 22, color: colors.text, textAlign: 'center' },
  text: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
});
