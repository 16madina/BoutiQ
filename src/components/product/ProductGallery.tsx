import { Image } from 'expo-image';
import { ChevronLeft, ChevronRight, Expand } from 'lucide-react-native';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { GlassSurface } from '@/components/GlassSurface';
import { colors, fonts, radii } from '@/theme';

import { ZoomViewer } from './ZoomViewer';

interface Props {
  /** Adresses des photos, la principale en premier. */
  images: string[];
  width: number;
  height: number;
  /** Image basse définition affichée pendant le chargement de la première photo. */
  placeholder?: string;
  /** Proportion connue de la première photo (hauteur / largeur). */
  firstAspect?: number;
  /** Espace réservé en bas (la feuille d'informations chevauche la galerie). */
  bottomInset?: number;
  /** Boutons posés sur la photo. */
  children?: ReactNode;
}

/**
 * Proportions proches du cadre : la photo le remplit. Sinon elle est montrée entière
 * sur un fond flouté de la même photo (jamais de produit coupé).
 */
const fits = (imageAspect: number | undefined, frameAspect: number) => imageAspect != null && Math.abs(imageAspect - frameAspect) / frameAspect < 0.22;

/** Galerie immersive : photos pleine largeur, pastilles de pagination, plein écran avec zoom. */
export function ProductGallery({ images, width, height, placeholder, firstAspect, bottomInset = 0, children }: Props) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [aspects, setAspects] = useState<Record<number, number>>(firstAspect ? { 0: firstAspect } : {});
  const many = images.length > 1;
  const frameAspect = height / width;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== index && next >= 0 && next < images.length) setIndex(next);
  };
  const goTo = (i: number) => {
    setIndex(i);
    scroller.current?.scrollTo({ x: i * width, animated: true });
  };

  return (
    <View style={{ width, height, backgroundColor: colors.placeholder }}>
      <ScrollView ref={scroller} horizontal pagingEnabled scrollEnabled={many} showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16}>
        {images.map((uri, i) => {
          const cover = fits(aspects[i], frameAspect);
          return (
            <Pressable key={uri + i} onPress={() => setViewer(i)} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} sur ${images.length}, ouvrir en plein écran`} style={{ width, height }}>
              {!cover ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={28} cachePolicy="memory-disk" /> : null}
              {!cover ? <View style={[StyleSheet.absoluteFill, styles.veil]} /> : null}
              <Image
                source={{ uri }}
                placeholder={i === 0 && placeholder ? { uri: placeholder } : undefined}
                style={[{ width, height }, !cover && { height: height - bottomInset }]}
                contentFit={cover ? 'cover' : 'contain'}
                transition={250}
                cachePolicy="memory-disk"
                onLoad={(e) => {
                  const a = e.source.height / e.source.width;
                  if (e.source.width && aspects[i] !== a) setAspects((prev) => ({ ...prev, [i]: a }));
                }}
                accessibilityIgnoresInvertColors
              />
            </Pressable>
          );
        })}
      </ScrollView>

      {children}

      {/* À la souris, on ne peut pas glisser : deux flèches font défiler les photos. */}
      {many && Platform.OS === 'web' && index > 0 ? (
        <Pressable onPress={() => goTo(index - 1)} accessibilityRole="button" accessibilityLabel="Photo précédente" style={[styles.arrow, { left: 12, top: (height - bottomInset) / 2 - 19 }]}>
          <ChevronLeft size={20} strokeWidth={2} color={colors.text} />
        </Pressable>
      ) : null}
      {many && Platform.OS === 'web' && index < images.length - 1 ? (
        <Pressable onPress={() => goTo(index + 1)} accessibilityRole="button" accessibilityLabel="Photo suivante" style={[styles.arrow, { right: 12, top: (height - bottomInset) / 2 - 19 }]}>
          <ChevronRight size={20} strokeWidth={2} color={colors.text} />
        </Pressable>
      ) : null}

      {/* Plusieurs photos : miniatures et position « 2 / 5 » ; une seule photo : aucun contrôle de pagination. */}
      <View style={[styles.footer, { bottom: bottomInset + 12 }]} pointerEvents="box-none">
        {many ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexShrink: 1 }} contentContainerStyle={styles.thumbs}>
            {images.map((uri, i) => (
              <Pressable key={uri + i} onPress={() => goTo(i)} accessibilityRole="button" accessibilityLabel={`Voir la photo ${i + 1}`} accessibilityState={{ selected: i === index }} style={[styles.thumb, i === index && styles.thumbOn]}>
                <Image source={{ uri }} style={styles.thumbImage} contentFit="cover" cachePolicy="memory-disk" />
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {many ? (
          <View style={styles.counter} accessibilityLabel={`Photo ${index + 1} sur ${images.length}`}>
            <GlassSurface borderRadius={radii.pill} />
            <Text style={styles.counterText}>
              {index + 1} / {images.length}
            </Text>
          </View>
        ) : null}
        <Pressable onPress={() => setViewer(index)} accessibilityRole="button" accessibilityLabel="Voir en plein écran" style={styles.expand}>
          <GlassSurface borderRadius={17} />
          <View>
            <Expand size={16} strokeWidth={2} color={colors.text} />
          </View>
        </Pressable>
      </View>

      {viewer !== null ? <ZoomViewer images={images} start={viewer} visible onClose={() => setViewer(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  veil: { backgroundColor: 'rgba(250,246,240,0.25)' },
  arrow: { position: 'absolute', width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlayLight },
  footer: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  thumbs: { gap: 6, paddingRight: 6 },
  thumb: { width: 42, height: 42, borderRadius: 11, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.75)', opacity: 0.85 },
  thumbOn: { borderColor: colors.caramel, opacity: 1 },
  thumbImage: { width: '100%', height: '100%' },
  counter: { marginLeft: 'auto', height: 28, paddingHorizontal: 11, borderRadius: radii.pill, overflow: 'hidden', justifyContent: 'center' },
  counterText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.text },
  expand: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
