import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

/**
 * Case obligatoire à l'inscription : âge (18 ans ou plus) et acceptation des textes légaux.
 * Les deux liens ouvrent les textes dans l'application.
 */
export function AgeTermsCheck({ checked, onChange, error }: { checked: boolean; onChange: (v: boolean) => void; error?: boolean }) {
  const toggle = () => {
    haptics.light();
    onChange(!checked);
  };
  // Les liens ne doivent pas cocher la case : on arrête l'appui avant qu'il remonte au texte.
  const open = (doc: 'conditions' | 'confidentialite') => (e: GestureResponderEvent) => {
    e?.stopPropagation?.();
    router.push({ pathname: '/legal/[doc]', params: { doc } });
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.row}>
        <Pressable
          onPress={toggle}
          hitSlop={10}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel="J’ai 18 ans ou plus et j’accepte les Conditions d’utilisation et la Politique de confidentialité"
          style={[styles.box, checked && styles.boxOn, error && !checked && styles.boxError]}
        >
          {checked && <Check size={15} color={colors.white} strokeWidth={3} />}
        </Pressable>
        <Text style={styles.text} onPress={toggle} suppressHighlighting>
          J’ai <Text style={styles.strong}>18 ans ou plus</Text> et j’accepte les{' '}
          <Text style={styles.link} onPress={open('conditions')} accessibilityRole="link">
            Conditions d’utilisation
          </Text>{' '}
          et la{' '}
          <Text style={styles.link} onPress={open('confidentialite')} accessibilityRole="link">
            Politique de confidentialité
          </Text>
          .
        </Text>
      </View>
      {error && !checked ? <Text style={styles.error}>Cochez la case pour confirmer votre âge et accepter les conditions.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  box: {
    width: 24,
    height: 24,
    marginTop: 1,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.buttonPrimary, borderColor: colors.buttonPrimary },
  boxError: { borderColor: colors.promo },
  text: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  strong: { fontFamily: fonts.semibold, color: colors.text },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.promo, marginLeft: 36 },
  link: { fontFamily: fonts.semibold, color: colors.cognac, textDecorationLine: 'underline' },
});
