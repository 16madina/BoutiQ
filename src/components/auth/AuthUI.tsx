/**
 * Éléments visuels de l'écran « Créer mon compte / Connexion » (maquette BoutiQ) :
 * photo en fond, carte givrée, champs avec icône, bouton dégradé, boutons Google et Play Store.
 * Couleurs fixes (pas de mode sombre) : l'écran repose sur la photo claire.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { fonts } from '@/theme';
import { haptics } from '@/utils/haptics';

export const AUTH = {
  ink: '#2B1A10',
  brown: '#4A2A16',
  body: '#3B2B20',
  muted: '#6E5B4D',
  gold: '#C9933F',
  link: '#7A3E14',
  field: '#FBF7F2',
  fieldBorder: '#EADFD3',
  error: '#B3261E',
};

const BG = require('../../../assets/auth/auth-bg.jpg');

/** Téléphone : version plus compacte pour que tout tienne dans l'écran sans défiler. */
export function useCompact() {
  const { width } = useWindowDimensions();
  return width < 600;
}

/**
 * Photo de fond. Grand écran : plein cadre, la femme à gauche du formulaire.
 * Téléphone : photo moins zoomée, calée en haut à gauche (la femme et les sacs restent visibles),
 * puis fondu vers le crème sous la carte.
 */
export function AuthBackground({ wide }: { wide: boolean }) {
  const { width, height } = useWindowDimensions();
  const RATIO = 1312 / 1199; // hauteur / largeur de la photo
  const phoneW = Math.max(width * 1.5, (height * 0.78) / RATIO);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#F3E7DA', overflow: 'hidden' }]} pointerEvents="none">
      {wide ? (
        <Image source={BG} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={{ left: '0%', top: '12%' }} />
      ) : (
        <>
          <Image source={BG} style={{ position: 'absolute', top: 0, left: -width * 0.12, width: phoneW, height: phoneW * RATIO }} contentFit="cover" />
          <LinearGradient
            colors={['rgba(243,231,218,0)', 'rgba(243,231,218,1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={{ position: 'absolute', left: 0, right: 0, top: phoneW * RATIO * 0.72, height: phoneW * RATIO * 0.28 + 2 }}
          />
        </>
      )}
      <LinearGradient
        colors={['rgba(250,243,234,0)', 'rgba(250,243,234,0.35)', 'rgba(250,243,234,0.6)']}
        start={{ x: 0, y: 0.3 }}
        end={{ x: 1, y: 0.3 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/** Titre de la maquette : grand titre brun, trait doré, sous-titre. */
export function AuthTitle({ title, subtitle }: { title: string; subtitle: string }) {
  const narrow = useCompact();
  return (
    <View style={{ alignItems: 'center', gap: narrow ? 6 : 10, alignSelf: 'stretch' }}>
      <Text style={[styles.title, narrow && { fontSize: 26, lineHeight: 31 }]} accessibilityRole="header">
        {title}
      </Text>
      <LinearGradient colors={['rgba(201,147,63,0)', AUTH.gold, 'rgba(201,147,63,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.underline} />
      <Text style={[styles.subtitle, narrow && { fontSize: 14 }]}>{subtitle}</Text>
    </View>
  );
}

/** Carte givrée qui contient le formulaire. */
export function AuthCard({ children }: { children: ReactNode }) {
  const compact = useCompact();
  return <View style={[styles.card, compact && { padding: 16, paddingTop: 18, borderRadius: 28, gap: 12 }]}>{children}</View>;
}

type InputProps = TextInputProps & { label: string; icon: LucideIcon; hint?: string; error?: string | null; secure?: boolean };

/** Champ arrondi avec icône et libellé ; œil pour afficher le mot de passe. */
export function AuthInput({ label, icon: Icon, hint, error, secure, style, ...rest }: InputProps) {
  const [hidden, setHidden] = useState(true);
  const compact = useCompact();
  return (
    <View style={{ gap: compact ? 6 : 8 }}>
      <View style={styles.labelRow}>
        <Icon size={20} color={AUTH.brown} strokeWidth={1.8} />
        <Text style={styles.label}>{label}</Text>
      </View>
      <View style={[styles.field, compact && { height: 46 }, !!error && { borderColor: AUTH.error }]}>
        <TextInput
          {...rest}
          secureTextEntry={secure && hidden}
          placeholderTextColor="#9A8B7F"
          style={[styles.input, style]}
          accessibilityLabel={label}
        />
        {secure && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityRole="button" accessibilityLabel={hidden ? 'Afficher le mot de passe' : 'Masquer le mot de passe'}>
            {hidden ? <Eye size={22} color={AUTH.ink} strokeWidth={1.8} /> : <EyeOff size={22} color={AUTH.ink} strokeWidth={1.8} />}
          </Pressable>
        )}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Bouton principal brun dégradé avec flèche. */
export function AuthButton({ label, onPress, disabled, loading }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const compact = useCompact();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading) }}
      style={({ pressed }) => [styles.btnShadow, (disabled || loading) && { opacity: 0.6 }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <LinearGradient colors={['#B97A35', '#8A4D1E', '#6B3612']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.btn, compact && { height: 50 }]}>
        {loading ? <ActivityIndicator color="#fff" /> : null}
        <Text style={styles.btnText}>{label}</Text>
        {!loading && <ArrowRight size={22} color="#fff" strokeWidth={2} />}
      </LinearGradient>
    </Pressable>
  );
}

export function OrDivider() {
  return (
    <View style={styles.orRow}>
      <View style={styles.orLine} />
      <Text style={styles.orText}>ou</Text>
      <View style={styles.orLine} />
    </View>
  );
}

function GoogleLogo({ size = 26 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <Path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <Path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <Path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </Svg>
  );
}

function AppleLogo({ size = 24, color = '#fff' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 384 512">
      <Path
        fill={color}
        d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"
      />
    </Svg>
  );
}

type Provider = 'google' | 'apple';

/** Boutons « Continuer avec Google » et « Continuer avec Apple » (noir, comme Apple l'exige). */
export function SocialButtons({ onPress, busy, googleSlot }: { onPress: (p: Provider) => void; busy?: Provider | null; googleSlot?: ReactNode }) {
  const compact = useCompact();
  // Site : bouton officiel Google (fourni par la page) au-dessus d'un bouton Apple de même forme.
  if (googleSlot) {
    return (
      <View style={{ gap: 10 }}>
        {googleSlot}
        <Pressable
          onPress={() => onPress('apple')}
          disabled={!!busy}
          style={({ pressed }) => [styles.appleWide, pressed && { opacity: 0.85 }, !!busy && busy !== 'apple' && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel="Continuer avec Apple"
        >
          {busy === 'apple' ? <ActivityIndicator color="#fff" /> : <AppleLogo size={18} />}
          <Text style={styles.appleWideText}>Continuer avec Apple</Text>
        </Pressable>
      </View>
    );
  }
  const Btn = ({ id, label }: { id: Provider; label: string }) => {
    const dark = id === 'apple';
    return (
      <Pressable
        onPress={() => {
          haptics.light();
          onPress(id);
        }}
        disabled={!!busy}
        style={({ pressed }) => [styles.social, compact && { minHeight: 50, borderRadius: 18 }, dark && styles.socialDark, pressed && { opacity: 0.85 }, !!busy && busy !== id && { opacity: 0.5 }]}
        accessibilityRole="button"
        accessibilityLabel={`Continuer avec ${label}`}
      >
        {busy === id ? <ActivityIndicator color={dark ? '#fff' : AUTH.ink} /> : id === 'google' ? <GoogleLogo /> : <AppleLogo />}
        <View style={{ flexShrink: 1 }}>
          <Text style={[styles.socialSmall, dark && { color: 'rgba(255,255,255,0.75)' }]}>Continuer avec</Text>
          <Text style={[styles.socialText, dark && { color: '#fff' }]}>{label}</Text>
        </View>
      </Pressable>
    );
  };
  return (
    <View style={styles.socialRow}>
      <Btn id="google" label="Google" />
      <Btn id="apple" label="Apple" />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, color: AUTH.brown, textAlign: 'center', letterSpacing: -0.5, textShadowColor: 'rgba(255,248,238,0.95)', textShadowRadius: 14 },
  underline: { width: 150, height: 3, borderRadius: 2, marginTop: -2 },
  subtitle: { fontFamily: fonts.medium, fontSize: 16.5, color: AUTH.body, textAlign: 'center', textShadowColor: 'rgba(255,248,238,1)', textShadowRadius: 10 },
  card: {
    borderRadius: 34,
    padding: 20,
    paddingTop: 24,
    gap: 16,
    backgroundColor: 'rgba(255,251,246,0.86)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.95)',
    shadowColor: '#B8792F',
    shadowOpacity: 0.28,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 14 },
    elevation: 8,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontFamily: fonts.semibold, fontSize: 15.5, color: AUTH.ink },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 54,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: AUTH.field,
    borderWidth: 1,
    borderColor: AUTH.fieldBorder,
  },
  input: { flex: 1, height: '100%', fontFamily: fonts.regular, fontSize: 16, color: AUTH.ink, outlineStyle: 'none' } as never,
  hint: { fontFamily: fonts.regular, fontSize: 13, color: AUTH.muted, marginLeft: 6 },
  error: { fontFamily: fonts.medium, fontSize: 13, color: AUTH.error, marginLeft: 6 },
  btnShadow: { borderRadius: 999, shadowColor: '#8A4D1E', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  btn: { height: 58, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderWidth: 1, borderColor: 'rgba(255,215,150,0.55)' },
  btnText: { fontFamily: fonts.semibold, fontSize: 18, color: '#fff' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 8 },
  orLine: { flex: 1, height: 1, backgroundColor: 'rgba(110,91,77,0.25)' },
  orText: { fontFamily: fonts.semibold, fontSize: 15, color: AUTH.ink },
  socialRow: { flexDirection: 'row', gap: 10 },
  social: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 8,
    borderRadius: 22,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: AUTH.fieldBorder,
    shadowColor: '#5C3A1E',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  socialDark: { backgroundColor: '#000', borderColor: '#000' },
  appleWide: { height: 44, borderRadius: 999, backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, maxWidth: 400, width: '100%', alignSelf: 'center' },
  appleWideText: { fontFamily: fonts.semibold, fontSize: 15, color: '#fff' },
  socialSmall: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 15, color: AUTH.muted },
  socialText: { fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 19, color: AUTH.ink },
});
