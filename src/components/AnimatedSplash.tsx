import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { consumeSkipSplash } from '@/theme/preference';

/** Animation du logo (vidéo verticale 9:16, sans son), jouée une fois à l'ouverture. */
const SOURCE = require('../../assets/splash/boutiq-splash.mp4');
/**
 * Couleurs relevées sur le bord haut et le bord bas de la vidéo, de gauche à droite : les bandes
 * au-dessus et en dessous d'elle prolongent son fond chocolat sans raccord visible.
 */
const BACKDROP = '#110606';
const TOP_EDGE = ['#0C0305', '#120707', '#170909', '#110606', '#0D0205'] as const;
const BOTTOM_EDGE = ['#0C0305', '#110508', '#180809', '#0E0306', '#070001'] as const;
/** Sécurité : l'application s'ouvre quand même si la vidéo ne démarre pas ou ne se termine pas. */
const MAX_MS = 9000;
const FADE_MS = 380;

function SplashVideo({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const opacity = useSharedValue(1);
  const leaving = useRef(false);

  const finish = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    opacity.value = withTiming(0, { duration: FADE_MS });
    setTimeout(onDone, FADE_MS + 40);
  }, [onDone, opacity]);

  const player = useVideoPlayer(SOURCE, (p) => {
    p.muted = true;
    p.loop = false;
    // La musique que la personne écoute déjà n'est pas coupée.
    p.audioMixingMode = 'mixWithOthers';
    p.play();
  });

  useEffect(() => {
    const ended = player.addListener('playToEnd', finish);
    const status = player.addListener('statusChange', (e) => {
      if (e.status === 'error') finish();
      // Dans un navigateur, la lecture demandée avant le chargement est ignorée : on la relance ici.
      if (e.status === 'readyToPlay' && !player.playing) player.play();
    });
    player.play();
    const timer = setTimeout(finish, MAX_MS);
    // « Réduire les animations » activé sur le téléphone : on ouvre directement l'application.
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => reduce && finish())
      .catch(() => {});
    return () => {
      ended.remove();
      status.remove();
      clearTimeout(timer);
    };
  }, [player, finish]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View style={[styles.screen, style]} accessibilityViewIsModal>
      <StatusBar style="light" />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient colors={TOP_EDGE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
        <LinearGradient colors={BOTTOM_EDGE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
      </View>
      <Pressable onPress={finish} style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Passer l’animation d’ouverture">
        {/* « contain » : toute la vidéo reste visible, le mot BoutiQ n'est jamais coupé sur les écrans étroits. */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Taille écrite en clair : une vidéo ne s'étire pas toute seule dans un navigateur. */}
          <VideoView player={player} style={{ width, height }} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} playsInline />
        </View>
      </Pressable>
    </Animated.View>
  );
}

/**
 * Écran d'ouverture animé. Il se pose par-dessus l'application déjà prête, joue la vidéo
 * une fois, puis s'efface. Un toucher le passe. Il n'est pas rejoué quand l'application
 * se relance seulement pour changer de thème.
 */
export function AnimatedSplash() {
  const [done, setDone] = useState(consumeSkipSplash);
  if (done) return null;
  return <SplashVideo onDone={() => setDone(true)} />;
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 2000, backgroundColor: BACKDROP },
});
