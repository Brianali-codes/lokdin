// src/components/TrackArtwork.tsx
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Disc3 } from 'lucide-react-native';
import { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { audioEngine } from '../audio/engine';
import type { LokdinTheme } from '../theme/themes';

const embeddedArtCache = new Map<string, string | null>();

interface TrackArtworkProps {
  uri?: string;
  artworkUri?: string | null;
  size: number;
  borderRadius?: number;
  theme: LokdinTheme;
  fallbackLabel?: string;
}

export const TrackArtwork = memo(function TrackArtwork({
  uri,
  artworkUri,
  size,
  borderRadius = 14,
  theme,
}: TrackArtworkProps) {
  const [resolvedUri, setResolvedUri] = useState<string | null>(artworkUri ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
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

    let active = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        const dataUri = b64 ? `data:image/jpeg;base64,${b64}` : null;
        embeddedArtCache.set(uri, dataUri);
        if (active) setResolvedUri(dataUri);
      })
      .catch(() => {
        embeddedArtCache.set(uri, null);
        if (active) setResolvedUri(null);
      });

    return () => {
      active = false;
    };
  }, [uri, artworkUri]);

  if (resolvedUri && !failed) {
    return (
      <View
        style={[
          styles.frame,
          {
            width: size,
            height: size,
            borderRadius,
            backgroundColor: theme.surfaceAlt,
          },
        ]}
      >
        <Image
          source={{ uri: resolvedUri }}
          style={{ width: size, height: size }}
          contentFit="cover"
          transition={240}
          cachePolicy="memory-disk"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  return (
    <LinearGradient
      colors={['#173445', '#0E1F2A']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius,
        },
      ]}
    >
      <Disc3
        size={Math.max(20, Math.round(size * 0.42))}
        color={theme.accent}
        strokeWidth={1.6}
      />
    </LinearGradient>
  );
});

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});