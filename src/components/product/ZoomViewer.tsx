import { Image } from "expo-image";
import { X } from "lucide-react-native";
import { useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassIconButton } from "@/design/components/GlassIconButton";
import { colors, fonts, radii } from "@/theme";

const MAX = 4;

/** Une photo zoomable : pincer, glisser quand elle est agrandie, double tap pour 2,5× / 1×. */
function ZoomablePhoto({
  uri,
  width,
  height,
  onZoom,
}: {
  uri: string;
  width: number;
  height: number;
  onZoom: (zoomed: boolean) => void;
}) {
  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);

  const clampPan = () => {
    "worklet";
    const maxX = ((scale.value - 1) * width) / 2;
    const maxY = ((scale.value - 1) * height) / 2;
    x.value = withSpring(Math.min(maxX, Math.max(-maxX, x.value)));
    y.value = withSpring(Math.min(maxY, Math.max(-maxY, y.value)));
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(MAX, Math.max(1, saved.value * e.scale));
    })
    .onEnd(() => {
      saved.value = scale.value;
      if (scale.value <= 1.02) {
        scale.value = withTiming(1);
        saved.value = 1;
        x.value = withTiming(0);
        y.value = withTiming(0);
      } else clampPan();
      runOnJS(onZoom)(saved.value > 1);
    });

  const pan = Gesture.Pan()
    .minPointers(1)
    .onStart(() => {
      sx.value = x.value;
      sy.value = y.value;
    })
    .onUpdate((e) => {
      if (saved.value <= 1) return;
      x.value = sx.value + e.translationX;
      y.value = sy.value + e.translationY;
    })
    .onEnd(() => {
      if (saved.value > 1) clampPan();
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const zoomIn = saved.value <= 1;
      saved.value = zoomIn ? 2.5 : 1;
      scale.value = withSpring(saved.value, { damping: 18 });
      if (!zoomIn) {
        x.value = withSpring(0);
        y.value = withSpring(0);
      }
      runOnJS(onZoom)(zoomIn);
    });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
      <Animated.View style={[{ width, height }, style]}>
        <Image
          source={{ uri }}
          style={{ width, height }}
          contentFit="contain"
          cachePolicy="memory-disk"
          transition={200}
          accessibilityIgnoresInvertColors
        />
      </Animated.View>
    </GestureDetector>
  );
}

/** Photos en plein écran, sur fond noir, à faire glisser et à zoomer. */
export function ZoomViewer({
  images,
  start,
  visible,
  onClose,
}: {
  images: string[];
  start: number;
  visible: boolean;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start);
  const [zoomed, setZoomed] = useState(false);

  // Glisser vers le bas (photo non zoomée) ferme le plein écran ; le fond s'éclaircit en suivant le doigt.
  const drag = useSharedValue(0);
  const dismiss = Gesture.Pan()
    .enabled(!zoomed)
    .activeOffsetY([-18, 18])
    .failOffsetX([-18, 18])
    .onUpdate((e) => {
      drag.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (drag.value > 120 || e.velocityY > 900) runOnJS(onClose)();
      else drag.value = withSpring(0, { damping: 18 });
    });
  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: drag.value }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(drag.value, [0, 300], [1, 0.35], "clamp"),
  }));

  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      presentationStyle="overFullScreen"
      transparent
    >
      <GestureHandlerRootView style={styles.root}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}
        />
        <GestureDetector gesture={dismiss}>
          <Animated.View style={[{ flex: 1 }, dragStyle]}>
            <ScrollView
              horizontal
              pagingEnabled
              scrollEnabled={!zoomed && images.length > 1}
              showsHorizontalScrollIndicator={false}
              contentOffset={{ x: start * width, y: 0 }}
              onMomentumScrollEnd={(e) =>
                setIndex(Math.round(e.nativeEvent.contentOffset.x / width))
              }
            >
              {images.map((uri, i) => (
                <View
                  key={uri + i}
                  style={{
                    width,
                    height,
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                  }}
                >
                  <ZoomablePhoto
                    uri={uri}
                    width={width}
                    height={height * 0.82}
                    onZoom={setZoomed}
                  />
                </View>
              ))}
            </ScrollView>
          </Animated.View>
        </GestureDetector>
        <View style={[styles.top, { top: insets.top + 8 }]}>
          {images.length > 1 ? (
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {index + 1} / {images.length}
              </Text>
            </View>
          ) : (
            <View />
          )}
          <GlassIconButton
            onPress={onClose}
            accessibilityLabel="Fermer les photos"
          >
            <X size={20} strokeWidth={2} color={colors.text} />
          </GlassIconButton>
        </View>
        <Text style={[styles.hint, { bottom: insets.bottom + 18 }]}>
          Pincez ou touchez deux fois pour zoomer · glissez vers le bas pour
          fermer
        </Text>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "transparent" },
  backdrop: { backgroundColor: "#0B0806" },
  top: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  counter: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: radii.pill,
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  counterText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.white,
  },
  hint: {
    position: "absolute",
    alignSelf: "center",
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: "rgba(255,255,255,0.55)",
  },
});
