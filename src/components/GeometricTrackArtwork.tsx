// src/components/GeometricTrackArtwork.tsx
import { memo, useEffect, useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
    ClipPath,
    Defs,
    Path,
    Rect,
    Stop,
    Image as SvgImage,
    LinearGradient as SvgLinearGradient,
} from 'react-native-svg';
import { audioEngine } from '../audio/engine';
import type { LokdinTheme } from '../theme/themes';

export type HousingShape = 'rounded' | 'pentagon' | 'hexagon' | 'teardrop' | 'diamond';

const SHAPE_SEQUENCE: HousingShape[] = [
  'rounded',
  'pentagon',
  'hexagon',
  'teardrop',
  'diamond',
];

// Normalized 100x100 SVG paths with smooth rounded vertices
const SHAPE_PATHS: Record<HousingShape, string> = {
  // 0: Classic rounded square
  rounded:
    'M 22 3 H 78 Q 97 3 97 22 V 78 Q 97 97 78 97 H 22 Q 3 97 3 78 V 22 Q 3 3 22 3 Z',
  // 1: Soft-cornered pentagon
  pentagon:
    'M 50 4 Q 53 4 56 6 L 93 33 Q 97 36 95 41 L 81 86 Q 79 92 73 92 H 27 Q 21 92 19 86 L 5 41 Q 3 36 7 33 L 44 6 Q 47 4 50 4 Z',
  // 2: Soft-cornered hexagon
  hexagon:
    'M 50 3 Q 53 3 56 5 L 90 25 Q 94 27 94 32 V 68 Q 94 73 90 75 L 56 95 Q 53 97 50 97 Q 47 97 44 95 L 10 75 Q 6 73 6 68 V 32 Q 6 27 10 25 L 44 5 Q 47 3 50 3 Z',
  // 3: Liquid teardrop
  teardrop:
    'M 50 4 C 54 4 89 37 89 62 C 89 83 72 96 50 96 C 28 96 11 83 11 62 C 11 37 46 4 50 4 Z',
  // 4: Faceted diamond / rounded rhombus
  diamond:
    'M 50 4 Q 54 4 57 7 L 93 43 Q 96 46 96 50 Q 96 54 93 57 L 57 93 Q 54 96 50 96 Q 46 96 43 93 L 7 57 Q 4 54 4 50 Q 4 46 7 43 L 43 7 Q 46 4 50 4 Z',
};

const embeddedArtCache = new Map<string, string | null>();

export function getHousingShapeForIndex(index: number): HousingShape {
  return SHAPE_SEQUENCE[((index % SHAPE_SEQUENCE.length) + SHAPE_SEQUENCE.length) % SHAPE_SEQUENCE.length];
}

interface GeometricTrackArtworkProps {
  uri?: string;
  artworkUri?: string | null;
  size?: number;
  shapeIndex?: number;
  shape?: HousingShape;
  theme: LokdinTheme;
}

export const GeometricTrackArtwork = memo(function GeometricTrackArtwork({
  uri,
  artworkUri,
  size = 132,
  shapeIndex = 0,
  shape,
  theme,
}: GeometricTrackArtworkProps) {
  const [resolvedUri, setResolvedUri] = useState<string | null>(artworkUri ?? null);
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const clipId = `geoClip_${uid}`;
  const rimId = `geoRim_${uid}`;
  const bgId = `geoBg_${uid}`;
  const sheenId = `geoSheen_${uid}`;

  const activeShape = shape ?? getHousingShapeForIndex(shapeIndex);
  const pathD = SHAPE_PATHS[activeShape];

  useEffect(() => {
    if (artworkUri) {
      setResolvedUri(artworkUri);
      return;
    }
    if (!uri) {
      setResolvedUri(null);
      return;
    }
    if (embeddedArtCache.has(uri)) {
      setResolvedUri(embeddedArtCache.get(uri) ?? null);
      return;
    }

    let mounted = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        embeddedArtCache.set(uri, b64 ?? null);
        if (mounted) setResolvedUri(b64 ?? null);
      })
      .catch(() => {
        if (mounted) setResolvedUri(null);
      });

    return () => {
      mounted = false;
    };
  }, [uri, artworkUri]);

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <ClipPath id={clipId}>
            <Path d={pathD} />
          </ClipPath>

          {/* Fallback optical glass gradient when track has no artwork */}
          <SvgLinearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={theme.surfaceAlt} stopOpacity="1" />
            <Stop offset="55%" stopColor={theme.accent} stopOpacity="0.32" />
            <Stop offset="100%" stopColor={theme.surface} stopOpacity="1" />
          </SvgLinearGradient>

          {/* Prismatic liquid-glass corner sheen */}
          <SvgLinearGradient id={sheenId} x1="10%" y1="0%" x2="85%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
            <Stop offset="30%" stopColor="#8AD8FF" stopOpacity="0.10" />
            <Stop offset="60%" stopColor="#000000" stopOpacity="0" />
            <Stop offset="100%" stopColor="#FFA96B" stopOpacity="0.18" />
          </SvgLinearGradient>

          {/* Chromatic specular glass rim */}
          <SvgLinearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={theme.isLight ? '0.95' : '0.78'} />
            <Stop offset="35%" stopColor="#8AD8FF" stopOpacity="0.55" />
            <Stop offset="70%" stopColor="#FFA96B" stopOpacity="0.50" />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.45" />
          </SvgLinearGradient>
        </Defs>

        {/* Base clipped fill */}
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${bgId})`} clipPath={`url(#${clipId})`} />

        {/* Artwork clipped cleanly inside geometric housing */}
        {resolvedUri ? (
          <SvgImage
            x="0"
            y="0"
            width="100"
            height="100"
            href={{ uri: resolvedUri }}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clipId})`}
          />
        ) : (
          <Path
            d="M 56 34 V 59 A 7 7 0 1 1 51 52.5 V 41 L 39 44 V 63 A 7 7 0 1 1 34 56.5 V 39 Z"
            fill={theme.textMuted}
            opacity={0.7}
            clipPath={`url(#${clipId})`}
          />
        )}

        {/* Subtle liquid glass sheen overlay */}
        <Path d={pathD} fill={`url(#${sheenId})`} />

        {/* Outer prismatic bevel stroke */}
        <Path
          d={pathD}
          fill="none"
          stroke={`url(#${rimId})`}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.34,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
});