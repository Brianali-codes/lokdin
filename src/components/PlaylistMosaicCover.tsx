// src/components/PlaylistMosaicCover.tsx
import { LinearGradient } from 'expo-linear-gradient';
import { Heart, ListMusic } from 'lucide-react-native';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ScannedTrack } from '../audio/engineContract';
import type { useLokdinApp } from '../context/LokdinAppContext';
import { TrackArtwork } from './TrackArtwork';

interface PlaylistMosaicCoverProps {
  tracks: ScannedTrack[];
  size: number;
  borderRadius?: number;
  isFavorites?: boolean;
  theme: ReturnType<typeof useLokdinApp>['theme'];
}

export const PlaylistMosaicCover = memo(function PlaylistMosaicCover({
  tracks,
  size,
  borderRadius = 18,
  isFavorites = false,
  theme,
}: PlaylistMosaicCoverProps) {
  // Prefer up to 4 unique albums for a varied 2x2 mosaic
  const mosaicTracks = useMemo(() => {
    if (tracks.length === 0) return [];
    const seenAlbums = new Set<string>();
    const unique: ScannedTrack[] = [];
    for (const t of tracks) {
      const key = (t.album || t.title).toLowerCase();
      if (!seenAlbums.has(key)) {
        seenAlbums.add(key);
        unique.push(t);
        if (unique.length === 4) break;
      }
    }
    if (unique.length < 4 && tracks.length >= 4) {
      for (const t of tracks) {
        if (!unique.includes(t)) {
          unique.push(t);
          if (unique.length === 4) break;
        }
      }
    }
    return unique;
  }, [tracks]);

  // Empty playlist fallback
  if (mosaicTracks.length === 0) {
    const gradColors: [string, string] = isFavorites
      ? [theme.accent, theme.accentSecondary]
      : [theme.surfaceAlt, theme.surface];
    const iconColor = isFavorites
      ? theme.isLight
        ? '#FFFFFF'
        : '#090B0E'
      : theme.textMuted;

    return (
      <View
        style={[
          styles.emptyWrap,
          {
            width: size,
            height: size,
            borderRadius,
            borderColor: theme.border,
          },
        ]}
      >
        <LinearGradient
          colors={gradColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {isFavorites ? (
          <Heart size={Math.round(size * 0.34)} color={iconColor} fill={iconColor} />
        ) : (
          <ListMusic size={Math.round(size * 0.34)} color={iconColor} strokeWidth={1.8} />
        )}
      </View>
    );
  }

  // 1 to 3 tracks: clean single cover
  if (mosaicTracks.length < 4) {
    const lead = mosaicTracks[0];
    return (
      <TrackArtwork
        uri={lead.uri}
        artworkUri={lead.artworkUri}
        size={size}
        borderRadius={borderRadius}
        theme={theme}
      />
    );
  }

  // 4+ tracks: crisp 2x2 mosaic grid
  const gap = 1.5;
  const tileSize = Math.floor((size - gap) / 2);

  return (
    <View
      style={[
        styles.mosaicWrap,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: theme.bg,
          borderColor: theme.border,
        },
      ]}
    >
      <View style={[styles.mosaicRow, { gap }]}>
        <TrackArtwork
          uri={mosaicTracks[0].uri}
          artworkUri={mosaicTracks[0].artworkUri}
          size={tileSize}
          borderRadius={0}
          theme={theme}
        />
        <TrackArtwork
          uri={mosaicTracks[1].uri}
          artworkUri={mosaicTracks[1].artworkUri}
          size={tileSize}
          borderRadius={0}
          theme={theme}
        />
      </View>
      <View style={[styles.mosaicRow, { gap }]}>
        <TrackArtwork
          uri={mosaicTracks[2].uri}
          artworkUri={mosaicTracks[2].artworkUri}
          size={tileSize}
          borderRadius={0}
          theme={theme}
        />
        <TrackArtwork
          uri={mosaicTracks[3].uri}
          artworkUri={mosaicTracks[3].artworkUri}
          size={tileSize}
          borderRadius={0}
          theme={theme}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  emptyWrap: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  mosaicWrap: {
    overflow: 'hidden',
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
  },
  mosaicRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});