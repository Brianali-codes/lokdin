// src/app/search.tsx
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatDurationMs } from '../audio/libraryUtils';
import { MiniPlayerBar } from '../components/MiniPlayerBar';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';

export default function SearchTab() {
  const { theme, allTracks, currentTrack, playTrackFromList } = useLokdinApp();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allTracks.slice(0, 30);
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [allTracks, query]);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <Text style={[styles.title, { color: theme.text }]}>Search</Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Songs, artists, albums..."
        placeholderTextColor={theme.textMuted}
        style={[
          styles.searchBar,
          { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text },
        ]}
      />

      <FlatList
        data={results}
        keyExtractor={(item, idx) => `${item.id}-${idx}`}
        contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 32 }}>
            No matches found.
          </Text>
        }
        renderItem={({ item, index }) => {
          const active = currentTrack?.id === item.id;
          return (
            <Pressable
              onPress={() => playTrackFromList(item, results, index)}
              style={[
                styles.row,
                {
                  backgroundColor: active ? theme.surface : theme.surfaceAlt,
                  borderColor: active ? theme.accent : 'transparent',
                  borderWidth: 1,
                },
              ]}
            >
              <TrackArtwork uri={item.uri} artworkUri={item.artworkUri} size={44} borderRadius={12} theme={theme} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: active ? theme.accent : theme.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
                  {item.artist} • {formatDurationMs(item.durationMs)}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />

      <MiniPlayerBar />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18, paddingTop: 12 },
  title: { fontSize: 22, fontWeight: '900', marginBottom: 10 },
  searchBar: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 10 },
  rowTitle: { fontSize: 14, fontWeight: '800' },
});