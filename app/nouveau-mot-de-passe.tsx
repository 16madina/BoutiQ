import * as ExpoLinking from 'expo-linking';
import { router } from 'expo-router';
import { CircleCheck, Lock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MIN_PASSWORD, openRecoveryLink, setNewPassword } from '@/api/authAccount';
import { AUTH, AuthBackground, AuthButton, AuthCard, AuthInput, AuthTitle } from '@/components/auth/AuthUI';
import { fonts } from '@/theme';
import { haptics } from '@/utils/haptics';

/**
 * Lien « Mot de passe oublié » reçu par e-mail : https://boutiq.pro/nouveau-mot-de-passe#access_token=…
 * La personne choisit un nouveau mot de passe ; elle est ensuite connectée.
 */
export default function NewPasswordScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [email, setEmail] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const url = Platform.OS === 'web' ? window.location.href : ((await ExpoLinking.getInitialURL()) ?? '');
      try {
        const address = await openRecoveryLink(url);
        if (!alive) return;
        setEmail(address);
        // Les jetons ne restent pas dans la barre d'adresse.
        if (Platform.OS === 'web') window.history.replaceState(null, '', window.location.pathname);
      } catch (e) {
        if (alive) setLinkError((e as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const save = async () => {
    if (loading) return;
    if (password.length < MIN_PASSWORD) return setError(`Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`);
    if (password !== again) return setError('Les deux mots de passe ne sont pas identiques.');
    setLoading(true);
    setError(null);
    try {
      await setNewPassword(password);
      haptics.success();
      setSaved(true);
    } catch (e) {
      haptics.medium();
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const heading = saved
    ? { title: 'Mot de passe changé', subtitle: 'Vous êtes connecté.' }
    : { title: 'Nouveau mot de passe', subtitle: email ? `Compte ${email}` : 'Un instant…' };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <AuthBackground wide={width >= 900} />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.column}>
          <AuthTitle title={linkError ? 'Lien expiré' : heading.title} subtitle={linkError ? 'Demandez un nouveau lien.' : heading.subtitle} />
          <AuthCard>
            {linkError ? (
              <View style={{ gap: 18 }}>
                <Text style={styles.text}>{linkError}</Text>
                <AuthButton label="Demander un nouveau lien" onPress={() => router.replace('/auth')} />
              </View>
            ) : saved ? (
              <View style={{ gap: 18, alignItems: 'center' }}>
                <CircleCheck size={44} color={AUTH.link} strokeWidth={1.6} />
                <Text style={styles.text}>Votre nouveau mot de passe est enregistré. Utilisez-le aussi pour vous connecter dans l’application.</Text>
                <AuthButton label="Continuer" onPress={() => router.replace('/account')} />
              </View>
            ) : !email ? (
              <ActivityIndicator color={AUTH.link} style={{ paddingVertical: 24 }} />
            ) : (
              <View style={{ gap: 16 }}>
                <AuthInput
                  label="Nouveau mot de passe"
                  icon={Lock}
                  secure
                  hint={`Au moins ${MIN_PASSWORD} caractères.`}
                  value={password}
                  onChangeText={(t) => {
                    setPassword(t);
                    setError(null);
                  }}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="••••••••"
                  returnKeyType="next"
                />
                <AuthInput
                  label="Confirmer le mot de passe"
                  icon={Lock}
                  secure
                  error={error}
                  value={again}
                  onChangeText={(t) => {
                    setAgain(t);
                    setError(null);
                  }}
                  textContentType="newPassword"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="••••••••"
                  onSubmitEditing={save}
                  returnKeyType="go"
                />
                <AuthButton label={loading ? 'Enregistrement…' : 'Enregistrer'} onPress={save} loading={loading} disabled={!password || !again} />
              </View>
            )}
          </AuthCard>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#1A100A' },
  body: { flexGrow: 1, paddingHorizontal: 20, alignItems: 'center' },
  column: { width: '100%', maxWidth: 440, gap: 22 },
  text: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: AUTH.ink, textAlign: 'center' },
});
