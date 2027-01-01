// src/components/VinylSleeveArtwork.tsx
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Disc3 } from 'lucide-react-native';
import { memo, useEffect, useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import Svg, {
    Circle,
    Defs,
    Stop,
    LinearGradient as SvgGrad,
} from 'react-native-svg';
import { audioEngine } from '../audio/engine';
import type { LokdinTheme } from '../theme/themes';

const sleeveArtCache = new Map<string, string | null>();

interface VinylSleeveArtworkProps {
  uri?: string;
  artworkUri?: string | null;
  size?: number;
  isActive?: boolean;
  theme: LokdinTheme;
}

export const VinylSleeveArtwork = memo(function VinylSleeveArtwork({
  uri,
  artworkUri,
  size = 136,
  isActive = false,
  theme,
}: VinylSleeveArtworkProps) {
  const [resolvedUri, setResolvedUri] = useState<string | null>(artworkUri ?? null);
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  const spin = useSharedValue(0);
  const peekShift = useSharedValue(isActive ? 7 : 0);

  useEffect(() => {
    peekShift.value = withSpring(isActive ? 7 : 0, {
      damping: 16,
      stiffness: 150,
    });

    if (isActive) {
      spin.value = withRepeat(
        withTiming(spin.value + 360, { duration: 9000, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(spin);
    }
  }, [isActive, peekShift, spin]);

  useEffect(() => {
    if (artworkUri) {
      setResolvedUri(artworkUri);
      return;
    }
    if (!uri) {
      setResolvedUri(null);
      return;
    }
    if (sleeveArtCache.has(uri)) {
      setResolvedUri(sleeveArtCache.get(uri) ?? null);
      return;
    }

    let mounted = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        sleeveArtCache.set(uri, b64 ?? null);
        if (mounted) setResolvedUri(b64 ?? null);
      })
      .catch(() => {
        if (mounted) setResolvedUri(null);
      });

    return () => {
      mounted = false;
    };
  }, [uri, artworkUri]);

  const discAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: peekShift.value },
      { rotate: `${spin.value % 360}deg` },
    ],
  }));

  const discSize = Math.round(size * 0.90);
  const peekAmount = Math.round(size * 0.17);
  const totalWidth = size + peekAmount;
  const half = discSize / 2;

  return (
    <View style={[styles.container, { width: totalWidth, height: size }]}>
      {/* Peeking Matte Vinyl Record */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.discWrap,
          {
            width: discSize,
            height: discSize,
            right: 4,
            top: (size - discSize) / 2,
          },
          discAnimStyle,
        ]}
      >
        <Svg width={discSize} height={discSize} viewBox={`0 0 ${discSize} ${discSize}`}>
          <Defs>
            {/* Subtle angled light reflection across vinyl grooves */}
            <SvgGrad id={`vSheen_${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.18" />
              <Stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.02" />
              <Stop offset="75%" stopColor="#8AD8FF" stopOpacity="0.12" />
              <Stop offset="100%" stopColor="#FFA96B" stopOpacity="0.10" />
            </SvgGrad>
          </Defs>

          <Circle
            cx={half}
            cy={half}
            r={half - 1}
            fill="#101216"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.1}
          />
          <Circle cx={half} cy={half} r={half - 1} fill={`url(#vSheen_${uid})`} />

          {/* Concentric Vinyl Micro-Grooves */}
          <Circle cx={half} cy={half} r={half * 0.90} fill="none" stroke="rgba(255,255,255,0.11)" strokeWidth={0.9} />
          <Circle cx={half} cy={half} r={half * 0.81} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={0.8} />
          <Circle cx={half} cy={half} r={half * 0.72} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth={0.9} />
          <Circle cx={half} cy={half} r={half * 0.63} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={0.8} />

          {/* Center Record Label + Spindle */}
          <Circle
            cx={half}
            cy={half}
            r={half * 0.36}
            fill={theme.accent}
            opacity={0.9}
          />
          <Circle
            cx={half}
            cy={half}
            r={half * 0.11}
            fill="#090A0D"
            stroke="rgba(255,255,255,0.35)"
            strokeWidth={1}
          />
        </Svg>
      </Animated.View>

      {/* Front Liquid Glass Album Jacket */}
      <LinearGradient
        colors={
          theme.isLight
            ? ['rgba(255,255,255,0.95)', 'rgba(175,225,255,0.55)', 'rgba(255,210,170,0.45)']
            : ['rgba(255,255,255,0.52)', 'rgba(130,215,255,0.28)', 'rgba(255,175,115,0.26)']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.sleeveBevel,
          { width: size, height: size, borderRadius: 16 },
        ]}
      >
        <View
          style={[
            styles.sleeveInner,
            {
              backgroundColor: theme.surfaceAlt,
              borderRadius: 15,
            },
          ]}
        >
          {resolvedUri ? (
            <Image
              source={{ uri: resolvedUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={140}
            />
          ) : (
            <View style={styles.fallbackWrap}>
              <Disc3 size={Math.round(size * 0.34)} color={theme.textMuted} />
            </View>
          )}

          {/* Left spine crease shadow for physical sleeve depth */}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(0,0,0,0.34)', 'rgba(255,255,255,0.14)', 'transparent']}
            locations={[0, 0.05, 0.14]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />

          {/* Subtle Liquid Glass diagonal optical sheen */}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0.24)', 'transparent', 'rgba(0,0,0,0.14)']}
            locations={[0, 0.38, 1]}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
      </LinearGradient>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'center',
  },
  discWrap: {
    position: 'absolute',
    shadowColor: '#000000',
    shadowOpacity: 0.48,
    shadowRadius: 10,
    shadowOffset: { width: 3, height: 5 },
    elevation: 6,
  },
  sleeveBevel: {
    padding: 1.25,
    shadowColor: '#000000',
    shadowOpacity: 0.42,
    shadowRadius: 12,
    shadowOffset: { width: 4, height: 6 },
    elevation: 10,
  },
  sleeveInner: {
    flex: 1,
    overflow: 'hidden',
  },
  fallbackWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});