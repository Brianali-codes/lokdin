// src/components/TrackArtwork.tsx
import { memo, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { audioEngine } from '../audio/engine';
import type { LokdinTheme } from '../theme/themes';

const embeddedArtCache = new Map<string, string | null>();

interface TrackArtworkProps {
  uri?: string;
  artworkUri?: string | null;
  size: number;
  borderRadius?: number;
  theme: Pick<LokdinTheme, 'surfaceAlt' | 'border' | 'accent' | 'textMuted'>;
  fallbackLabel?: string;
}

export const TrackArtwork = memo(function TrackArtwork({
  uri,
  artworkUri,
  size,
  borderRadius = 10,
  theme,
  fallbackLabel = '♪',
}: TrackArtworkProps) {
  const [resolvedUri, setResolvedUri] = useState<string | null>(artworkUri ?? null);
  const [failedPrimary, setFailedPrimary] = useState(false);

  useEffect(() => {
    setFailedPrimary(false);
    setResolvedUri(artworkUri ?? null);
  }, [uri, artworkUri]);

  useEffect(() => {
    if (!uri) return;
    if (resolvedUri && !failedPrimary) return;

    if (embeddedArtCache.has(uri)) {
      const cached = embeddedArtCache.get(uri) ?? null;
      if (cached) setResolvedUri(cached);
      return;
    }

    let mounted = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        embeddedArtCache.set(uri, b64);
        if (mounted && b64) {
          setResolvedUri(b64);
          setFailedPrimary(false);
        }
      })
      .catch(() => {
        embeddedArtCache.set(uri, null);
      });

    return () => {
      mounted = false;
    };
  }, [uri, resolvedUri, failedPrimary]);

  if (resolvedUri && !failedPrimary) {
    return (
      <Image
        source={{ uri: resolvedUri }}
        onError={() => setFailedPrimary(true)}
        style={{
          width: size,
          height: size,
          borderRadius,
          backgroundColor: theme.surfaceAlt,
        }}
        resizeMode="cover"
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
        },
      ]}
    >
      <Text style={{ color: theme.accent, fontSize: Math.max(16, size * 0.36), fontWeight: '600' }}>
        {fallbackLabel}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  fallback: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});