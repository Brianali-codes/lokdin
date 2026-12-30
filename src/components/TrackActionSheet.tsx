// src/components/TrackActionSheet.tsx
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ScannedTrack } from '../audio/engineContract';
import { formatDurationMs } from '../audio/libraryUtils';
import { DEFAULT_VIBE_TAGS } from '../audio/lokdinIdentity';
import { useLokdinApp } from '../context/LokdinAppContext';
import { TrackArtwork } from './TrackArtwork';

interface TrackActionSheetProps {
  track: ScannedTrack | null;
  onClose: () => void;
}

export function TrackActionSheet({ track, onClose }: TrackActionSheetProps) {
  const {
    theme,
    dspThemeTokens,
    playlists,
    createPlaylist,
    addTrackToPlaylist,
    playNext,
    addToQueue,
    trackMeta,
    setTrackRating,
    toggleFavorite,
    vibeTagsByTrack,
    toggleTrackVibeTag,
  } = useLokdinApp();

  const [pickingPlaylist, setPickingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!track) return null;

  const meta = trackMeta[track.id];
  const rating = meta?.rating ?? 0;
  const trackVibes = vibeTagsByTrack[track.id] ?? [];
  const isFav =
    playlists.find((p) => p.id === 'pl_favorites')?.trackIds.includes(track.id) ?? false;

  const closeAll = () => {
    setPickingPlaylist(false);
    setNewPlaylistName('');
    setFeedback(null);
    onClose();
  };

  return (
    <Modal visible={Boolean(track)} transparent animationType="slide" onRequestClose={closeAll}>
      <Pressable style={styles.backdrop} onPress={closeAll}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.sheet,
            { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius },
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <TrackArtwork
              uri={track.uri}
              artworkUri={track.artworkUri}
              size={50}
              borderRadius={10}
              theme={theme}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {track.title}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
                {track.artist} • {track.album}
              </Text>
            </View>
            <Pressable onPress={() => toggleFavorite(track.id)} style={styles.favBtn}>
              <Text style={{ color: isFav ? theme.accent : theme.textMuted, fontSize: 22 }}>
                {isFav ? '♥' : '♡'}
              </Text>
            </Pressable>
          </View>

          {feedback ? (
            <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12 }}>{feedback}</Text>
          ) : null}

          {pickingPlaylist ? (
            <View style={{ gap: 10 }}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>ADD TO PLAYLIST</Text>
              <View style={styles.newPlRow}>
                <TextInput
                  value={newPlaylistName}
                  onChangeText={setNewPlaylistName}
                  placeholder="New playlist name..."
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text },
                  ]}
                />
                <Pressable
                  onPress={() => {
                    if (!newPlaylistName.trim()) return;
                    createPlaylist(newPlaylistName, track.id);
                    setFeedback(`Created "${newPlaylistName.trim()}" & added song`);
                    setNewPlaylistName('');
                    setPickingPlaylist(false);
                  }}
                  style={[styles.createBtn, { backgroundColor: theme.accent }]}
                >
                  <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 12 }}>
                    Create
                  </Text>
                </Pressable>
              </View>

              <ScrollView style={{ maxHeight: 200 }}>
                {playlists.map((pl) => {
                  const alreadyIn = pl.trackIds.includes(track.id);
                  return (
                    <Pressable
                      key={pl.id}
                      onPress={() => {
                        const ok = addTrackToPlaylist(pl.id, track.id);
                        setFeedback(ok ? `Added to "${pl.name}"` : `Already in "${pl.name}"`);
                        setPickingPlaylist(false);
                      }}
                      style={[
                        styles.actionRow,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                      ]}
                    >
                      <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }}>{pl.name}</Text>
                      <Text style={{ color: alreadyIn ? theme.accent : theme.textMuted, fontSize: 12 }}>
                        {alreadyIn ? 'Added ✓' : `${pl.trackIds.length} songs`}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Pressable onPress={() => setPickingPlaylist(false)}>
                <Text style={{ color: theme.textMuted, textAlign: 'center', fontWeight: '700' }}>
                  ← Back
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {/* 5-Star Rating */}
              <View style={[styles.ratingRow, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
                <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '700' }}>Rating</Text>
                <View style={styles.stars}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Pressable
                      key={star}
                      onPress={() => setTrackRating(track.id, star === rating ? 0 : star)}
                    >
                      <Text style={{ fontSize: 22, color: star <= rating ? theme.accent : theme.textMuted }}>
                        ★
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* Vibe Crate Tags */}
              <View style={{ gap: 6 }}>
                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>VIBE CRATE TAGS</Text>
                <View style={styles.vibeGrid}>
                  {DEFAULT_VIBE_TAGS.map((tag) => {
                    const active = trackVibes.includes(tag);
                    return (
                      <Pressable
                        key={tag}
                        onPress={() => {
                          toggleTrackVibeTag(track.id, tag);
                          setFeedback(active ? `Removed "${tag}"` : `Tagged "${tag}"`);
                        }}
                        style={[
                          styles.vibeChip,
                          {
                            backgroundColor: active ? theme.accent : theme.surfaceAlt,
                            borderColor: active ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? dspThemeTokens.accentText : theme.text,
                            fontSize: 11,
                            fontWeight: '700',
                          }}
                        >
                          {active ? '✓ ' : '+ '}
                          {tag}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <Pressable
                onPress={async () => {
                  await playNext(track);
                  setFeedback('Queued to Play Next');
                }}
                style={[styles.actionRow, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={[styles.actionText, { color: theme.text }]}>⏭  Play Next</Text>
              </Pressable>

              <Pressable
                onPress={async () => {
                  await addToQueue(track);
                  setFeedback('Added to end of Queue');
                }}
                style={[styles.actionRow, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={[styles.actionText, { color: theme.text }]}>☰  Add to Queue</Text>
              </Pressable>

              <Pressable
                onPress={() => setPickingPlaylist(true)}
                style={[styles.actionRow, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={[styles.actionText, { color: theme.text }]}>＋  Add to Playlist</Text>
              </Pressable>

              {/* Metadata Footer */}
              <View style={[styles.infoBox, { backgroundColor: theme.bg, borderColor: theme.border }]}>
                <Text style={{ color: theme.textMuted, fontSize: 11 }} numberOfLines={2}>
                  {track.path || track.uri}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 4 }}>
                  {formatDurationMs(track.durationMs)} • {track.mimeType || 'audio'}{' '}
                  {track.bitrate ? `• ${Math.round(track.bitrate / 1000)} kbps` : ''} • Plays:{' '}
                  {meta?.playCount ?? 0}
                </Text>
              </View>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
    padding: 14,
  },
  sheet: { borderWidth: 1, padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 15, fontWeight: '800' },
  favBtn: { padding: 6 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  newPlRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  createBtn: { borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  ratingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stars: { flexDirection: 'row', gap: 8 },
  vibeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  vibeChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  actionText: { fontSize: 14, fontWeight: '700' },
  infoBox: { borderWidth: 1, borderRadius: 10, padding: 10 },
});