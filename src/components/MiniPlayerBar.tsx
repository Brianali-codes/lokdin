// src/components/MiniPlayerBar.tsx
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { audioEngine } from '../audio/engine';
import { useLokdinApp } from '../context/LokdinAppContext';
import { TrackArtwork } from './TrackArtwork';

export function MiniPlayerBar() {
  const router = useRouter();
  const { theme, currentTrack } = useLokdinApp();
  const [isPlaying, setIsPlaying] = useState(false);
  const [progressPct, setProgressPct] = useState(0);

  useEffect(() => {
    let active = true;
    const id = setInterval(async () => {
      const snap = await audioEngine.getPlaybackSnapshot();
      if (!active) return;
      setIsPlaying(snap.isPlaying);
      const dur = snap.durationMs || currentTrack?.durationMs || 0;
      setProgressPct(dur > 0 ? Math.min(100, (snap.positionMs / dur) * 100) : 0);
    }, 400);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [currentTrack?.durationMs]);

  if (!currentTrack) return null;

  return (
    <Pressable
      onPress={() => router.push('/')}
      style={[
        styles.bar,
        { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
      ]}
    >
      <View style={[styles.progressTrack, { backgroundColor: theme.knobTrack }]}>
        <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: theme.accent }]} />
      </View>
      <View style={styles.row}>
        <TrackArtwork
          uri={currentTrack.uri}
          artworkUri={currentTrack.artworkUri}
          size={40}
          borderRadius={8}
          theme={theme}
        />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {currentTrack.title}
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 11 }} numberOfLines={1}>
            {currentTrack.artist}
          </Text>
        </View>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            if (isPlaying) audioEngine.pause();
            else audioEngine.play();
          }}
          style={[styles.btn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Text style={{ color: theme.accent, fontWeight: '900', fontSize: 14 }}>
            {isPlaying ? '❚❚' : '▶'}
          </Text>
        </Pressable>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            audioEngine.skipNext();
          }}
          style={[styles.btn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>⏭</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { borderWidth: 1, overflow: 'hidden', marginVertical: 6 },
  progressTrack: { height: 2.5, width: '100%' },
  progressFill: { height: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 },
  title: { fontSize: 13, fontWeight: '800' },
  btn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});