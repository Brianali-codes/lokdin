// src/app/playlists.tsx
import { useMemo, useState } from 'react';
import {
    FlatList,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { formatDurationMs } from '../audio/libraryUtils';
import { MiniPlayerBar } from '../components/MiniPlayerBar';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';

export default function PlaylistsTab() {
  const {
    theme,
    allTracks,
    currentTrack,
    playlists,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    playTrackFromList,
  } = useLokdinApp();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');

  const trackMap = useMemo(() => new Map(allTracks.map((t) => [t.id, t])), [allTracks]);
  const activePl = useMemo(
    () => playlists.find((p) => p.id === selectedId) ?? null,
    [playlists, selectedId]
  );

  const activeTracks = useMemo(() => {
    if (!activePl) return [];
    return activePl.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
  }, [activePl, trackMap]);

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => activePl && setSelectedId(null)}>
          <Text style={[styles.title, { color: theme.text }]}>
            {activePl ? `← ${activePl.name}` : 'Playlists'}
          </Text>
        </Pressable>
        <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>
          {activePl ? `${activeTracks.length} songs` : `${playlists.length} lists`}
        </Text>
      </View>

      {!activePl ? (
        <>
          <View style={styles.createRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="New playlist name..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text },
              ]}
            />
            <Pressable
              onPress={() => {
                if (!newName.trim()) return;
                createPlaylist(newName.trim());
                setNewName('');
              }}
              style={[styles.addBtn, { backgroundColor: theme.accent }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>+ New</Text>
            </Pressable>
          </View>

          <FlatList
            data={playlists}
            keyExtractor={(p) => p.id}
            contentContainerStyle={{ gap: 10, paddingBottom: 14 }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => setSelectedId(item.id)}
                style={[styles.card, { backgroundColor: theme.surfaceAlt }]}
              >
                <View style={[styles.iconBox, { backgroundColor: theme.accent }]}>
                  <Text style={{ color: '#FFF', fontSize: 17 }}>
                    {item.id === 'pl_favorites' ? '♥' : '♫'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>{item.name}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    {item.trackIds.length} songs
                  </Text>
                </View>
                {item.id !== 'pl_favorites' && (
                  <Pressable onPress={() => deletePlaylist(item.id)} style={{ padding: 8 }}>
                    <Text style={{ color: theme.danger, fontWeight: '800' }}>✕</Text>
                  </Pressable>
                )}
              </Pressable>
            )}
          />
        </>
      ) : (
        <FlatList
          data={activeTracks}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
          ListEmptyComponent={
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
              No songs in this playlist yet.
            </Text>
          }
          renderItem={({ item, index }) => (
            <Pressable
              onPress={() => playTrackFromList(item, activeTracks, index)}
              style={[
                styles.card,
                {
                  backgroundColor: currentTrack?.id === item.id ? theme.surface : theme.surfaceAlt,
                  borderColor: currentTrack?.id === item.id ? theme.accent : 'transparent',
                  borderWidth: 1,
                },
              ]}
            >
              <TrackArtwork uri={item.uri} artworkUri={item.artworkUri} size={44} borderRadius={12} theme={theme} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
                  {item.artist} • {formatDurationMs(item.durationMs)}
                </Text>
              </View>
              <Pressable
                onPress={() => removeTrackFromPlaylist(activePl.id, item.id)}
                style={{ padding: 8 }}
              >
                <Text style={{ color: theme.danger, fontWeight: '800' }}>✕</Text>
              </Pressable>
            </Pressable>
          )}
        />
      )}

      <MiniPlayerBar />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18, paddingTop: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '900' },
  createRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  input: { flex: 1, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9, fontSize: 13 },
  addBtn: { borderRadius: 16, paddingHorizontal: 16, justifyContent: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 11 },
  iconBox: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '800' },
});