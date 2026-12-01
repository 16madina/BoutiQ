import { Image, type ImageContentFit } from 'expo-image';
import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PayChannel, PayChannelInfo } from '@/api/payments';
import { colors, fonts, radii } from '@/theme';
import { haptics } from '@/utils/haptics';

/** Logos officiels des opérateurs (fournis par FeexPay, docs.feexpay.me/operator/). */
// zoom / fx / fy : agrandit l'image et centre la partie utile (ex. le mot « orange », petit sur sa carte).
const LOGOS: Record<string, { src: number; fit: ImageContentFit; bg: string; zoom?: number; fx?: number; fy?: number }> = {
  wave: { src: require('../../assets/operators/wave.png'), fit: 'cover', bg: '#1DC3F0' },
  orange: { src: require('../../assets/operators/orange.png'), fit: 'cover', bg: '#FF7900', zoom: 2.4, fx: 0.5, fy: 0.7 },
  mtn: { src: require('../../assets/operators/mtn.png'), fit: 'cover', bg: '#FFCB05' },
  moov: { src: require('../../assets/operators/moov.png'), fit: 'cover', bg: '#FFFFFF' },
  djamo: { src: require('../../assets/operators/djamo.png'), fit: 'cover', bg: '#000000' },
  free: { src: require('../../assets/operators/free.png'), fit: 'contain', bg: '#FFFFFF' },
  celtiis: { src: require('../../assets/operators/celtiis.png'), fit: 'contain', bg: '#FFFFFF' },
  togocom: { src: require('../../assets/operators/togocom.png'), fit: 'contain', bg: '#FFFFFF' },
};

const W = 64;
const H = 40;
const zoomed = (z = 1, fx = 0.5, fy = 0.5) =>
  z === 1 ? StyleSheet.absoluteFill : { position: 'absolute' as const, width: W * z, height: H * z, left: -(W * z - W) * fx, top: -(H * z - H) * fy };

/** « wave_ci » → logo Wave, « moov_tg » → logo Moov… */
export const operatorLogo = (id: string) => LOGOS[id.split('_')[0]];

/** Choix du service Mobile Money avec les vrais logos (Commander et Retirer). */
export function PayChannelPicker({ channels, selected, onSelect }: { channels: PayChannelInfo[]; selected?: PayChannel; onSelect: (id: PayChannel) => void }) {
  return (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {channels.map((c) => {
        const active = selected === c.id;
        const logo = operatorLogo(c.id);
        return (
          <Pressable
            key={c.id}
            onPress={() => {
              haptics.selection();
              onSelect(c.id);
            }}
            style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && { opacity: 0.85 }]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={c.label}
          >
            <View style={[styles.logo, { backgroundColor: logo?.bg ?? c.color }]}>
              {logo ? <Image source={logo.src} style={zoomed(logo.zoom, logo.fx, logo.fy)} contentFit={logo.fit} contentPosition="center" /> : null}
            </View>
            <Text style={[styles.label, active && { color: colors.text }]} numberOfLines={1}>
              {c.label}
            </Text>
            {active ? (
              <View style={styles.check}>
                <Check size={12} color={colors.white} strokeWidth={3} />
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  item: {
    width: '31%',
    flexGrow: 1,
    maxWidth: '32.5%',
    alignItems: 'center',
    gap: 7,
    paddingTop: 10,
    paddingBottom: 9,
    paddingHorizontal: 6,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  itemActive: { borderWidth: 2, borderColor: colors.text, paddingTop: 9, paddingBottom: 8, paddingHorizontal: 5 },
  logo: { width: W, height: H, borderRadius: 9, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.08)' },
  label: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.textSecondary },
  check: { position: 'absolute', top: 6, right: 6, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
});
