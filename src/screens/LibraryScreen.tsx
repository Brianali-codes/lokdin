// src/screens/LibraryScreen.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type { MusicFolder, ScannedTrack } from '../audio/engineContract';
import {
  filterByCategory,
  formatDurationMs,
  LIBRARY_CATEGORIES,
  type LibraryCategoryId,
  SORT_ORDERS,
  type SortOrderId,
  sortTracks,
  splitMultiValueTag,
} from '../audio/libraryUtils';
import {
  BUILTIN_SMART_CRATES,
  DEFAULT_VIBE_TAGS,
  evaluateSmartCrate,
  type SmartCrateRule,
} from '../audio/lokdinIdentity';
import { MiniPlayerBar } from '../components/MiniPlayerBar';
import { TrackActionSheet } from '../components/TrackActionSheet';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import type { DspThemeTokens } from './DspRackScreen';

interface LibraryScreenProps {
  theme?: Partial<DspThemeTokens>;
  onTrackSelected?: (track: ScannedTrack, queue: ScannedTrack[], index: number) => void;
}

type ExtendedCategoryId = LibraryCategoryId | 'smart_crates';

function shortCodec(mime?: string, bitrate?: number): string {
  const fmt = (mime || '').replace(/^audio\//i, '').replace(/^x-/i, '').toUpperCase();
  const kbps = bitrate && bitrate > 0 ? `${Math.round(bitrate / 1000)}k` : '';
  return [fmt, kbps].filter(Boolean).join(' ');
}

export default function LibraryScreen({ onTrackSelected }: LibraryScreenProps) {
  const {
    theme,
    dspThemeTokens,
    allTracks,
    setAllTracks,
    currentTrack,
    queue,
    playTrackFromList,
    removeFromQueue,
    clearQueue,
    undoQueue,
    canUndoQueue,
    stashQueue,
    restoreStashedQueue,
    hasStashedQueue,
    playlists,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    exportPlaylistM3u8,
    trackMeta,
    bookmarks,
    removeBookmark,
    vibeTagsByTrack,
    customSmartCrates,
    addCustomSmartCrate,
    deleteCustomSmartCrate,
    lastSession,
    resumeLastSession,
  } = useLokdinApp();

  const [folders, setFolders] = useState<MusicFolder[]>([]);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [category, setCategory] = useState<ExtendedCategoryId>('all_songs');
  const [sortOrder, setSortOrder] = useState<SortOrderId>('title');
  const [reverseSort, setReverseSort] = useState(false);
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activeCrateId, setActiveCrateId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [actionTrack, setActionTrack] = useState<ScannedTrack | null>(null);
  const [showFoldersModal, setShowFoldersModal] = useState(false);
  const [showSortModal, setShowSortModal] = useState(false);
  const [showCrateModal, setShowCrateModal] = useState(false);
  const [newPlName, setNewPlName] = useState('');
  const [exportedM3u, setExportedM3u] = useState<string | null>(null);

  // Custom Smart Crate builder state
  const [crateName, setCrateName] = useState('');
  const [crateVibe, setCrateVibe] = useState<string | undefined>(undefined);
  const [crateLossless, setCrateLossless] = useState(false);
  const [crateMinRating, setCrateMinRating] = useState<number>(0);

  const requestAudioPermission = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    const perm =
      Number(Platform.Version) >= 33
        ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_AUDIO
        : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
    const result = await PermissionsAndroid.request(perm);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }, []);

  const runScan = useCallback(
    async (folderFilter: string[] = selectedFolders) => {
      setScanning(true);
      try {
        const granted = await requestAudioPermission();
        if (!granted) return;
        const [foundFolders, foundTracks] = await Promise.all([
          audioEngine.getMusicFolders(),
          audioEngine.scanLibrary(folderFilter, 5000),
        ]);
        setFolders(foundFolders);
        setAllTracks(foundTracks);
      } finally {
        setScanning(false);
      }
    },
    [requestAudioPermission, selectedFolders, setAllTracks]
  );

  useEffect(() => {
    if (allTracks.length === 0) runScan([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trackById = useMemo(
    () => new Map(allTracks.map((t) => [t.id, t])),
    [allTracks]
  );

  const allCrates = useMemo<SmartCrateRule[]>(
    () => [...BUILTIN_SMART_CRATES, ...customSmartCrates],
    [customSmartCrates]
  );

  const activeCrate = useMemo(
    () => allCrates.find((c) => c.id === activeCrateId) ?? null,
    [allCrates, activeCrateId]
  );

  const categoryTabs = useMemo(
    () => [
      { id: 'all_songs' as ExtendedCategoryId, label: 'All Songs' },
      { id: 'smart_crates' as ExtendedCategoryId, label: '★ Smart Crates' },
      ...LIBRARY_CATEGORIES.filter((c) => c.id !== 'all_songs').map((c) => ({
        id: c.id as ExtendedCategoryId,
        label: c.label,
      })),
    ],
    []
  );

  const groupedMode =
    category === 'folders' ||
    category === 'albums' ||
    category === 'artists' ||
    category === 'album_artists' ||
    category === 'genres' ||
    category === 'composers' ||
    category === 'years';

  const groups = useMemo(() => {
    if (!groupedMode) return [];
    const counts = new Map<string, { count: number; sample?: ScannedTrack }>();

    for (const t of allTracks) {
      let keys: string[] = [];
      if (category === 'folders') keys = [t.folderPath || 'Unknown Folder'];
      else if (category === 'albums') keys = [t.album || 'Unknown Album'];
      else if (category === 'artists') keys = splitMultiValueTag(t.artist);
      else if (category === 'album_artists') keys = splitMultiValueTag(t.albumArtist);
      else if (category === 'genres') keys = splitMultiValueTag(t.genre || 'Unknown Genre');
      else if (category === 'composers') keys = splitMultiValueTag(t.composer || 'Unknown Composer');
      else if (category === 'years') keys = [t.year ? String(t.year) : 'Unknown Year'];

      for (const k of keys) {
        const existing = counts.get(k);
        if (existing) existing.count += 1;
        else counts.set(k, { count: 1, sample: t });
      }
    }

    const q = query.trim().toLowerCase();
    return Array.from(counts.entries())
      .filter(([name]) => !q || name.toLowerCase().includes(q))
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, info]) => ({ name, count: info.count, sample: info.sample }));
  }, [groupedMode, allTracks, category, query]);

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) ?? null,
    [playlists, activePlaylistId]
  );

  const visibleTracks = useMemo(() => {
    if (category === 'smart_crates' && activeCrate) {
      const matched = evaluateSmartCrate(allTracks, activeCrate, trackMeta, vibeTagsByTrack);
      return sortTracks(matched, sortOrder, reverseSort, trackMeta);
    }
    if (category === 'playlists' && activePlaylist) {
      return activePlaylist.trackIds
        .map((id) => trackById.get(id))
        .filter((t): t is ScannedTrack => Boolean(t));
    }
    if (category === 'queue') return queue;

    const baseCategory: LibraryCategoryId =
      category === 'smart_crates' ? 'all_songs' : category;
    let list = filterByCategory(allTracks, baseCategory, trackMeta);

    if (groupedMode && activeGroup) {
      list = list.filter((t) => {
        if (category === 'folders') return t.folderPath === activeGroup;
        if (category === 'albums') return t.album === activeGroup;
        if (category === 'artists') return splitMultiValueTag(t.artist).includes(activeGroup);
        if (category === 'album_artists') return splitMultiValueTag(t.albumArtist).includes(activeGroup);
        if (category === 'genres') return splitMultiValueTag(t.genre || 'Unknown Genre').includes(activeGroup);
        if (category === 'composers') return splitMultiValueTag(t.composer || 'Unknown Composer').includes(activeGroup);
        if (category === 'years') return (t.year ? String(t.year) : 'Unknown Year') === activeGroup;
        return true;
      });
    }

    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      );
    }

    return sortTracks(list, sortOrder, reverseSort, trackMeta);
  }, [
    allTracks,
    category,
    activeCrate,
    activePlaylist,
    trackById,
    queue,
    trackMeta,
    vibeTagsByTrack,
    groupedMode,
    activeGroup,
    query,
    sortOrder,
    reverseSort,
  ]);

  const handlePlayTrack = useCallback(
    async (track: ScannedTrack, index: number) => {
      await playTrackFromList(track, visibleTracks, index);
      onTrackSelected?.(track, visibleTracks, index);
    },
    [playTrackFromList, visibleTracks, onTrackSelected]
  );

  const toggleFolder = (path: string) => {
    setSelectedFolders((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* 1-Tap Session Checkpoint Resume Banner */}
      {lastSession && currentTrack?.id !== lastSession.trackId && allTracks.length > 0 && (
        <Pressable
          onPress={() => resumeLastSession()}
          style={[
            styles.resumeBanner,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.accent },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.accent, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>
              RESUME LAST SESSION
            </Text>
            <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
              {lastSession.trackTitle} @ {formatDurationMs(lastSession.positionMs)}
            </Text>
          </View>
          <Text style={{ color: theme.accent, fontWeight: '900', fontSize: 13 }}>▶</Text>
        </Pressable>
      )}

      {/* Search + Folder/Sort Actions */}
      <View style={styles.topRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search songs, artists, albums..."
          placeholderTextColor={theme.textMuted}
          style={[
            styles.searchInput,
            { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text },
          ]}
        />
        <Pressable
          onPress={() => setShowFoldersModal(true)}
          style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>Folders</Text>
        </Pressable>
        <Pressable
          onPress={() => setShowSortModal(true)}
          style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12 }}>Sort</Text>
        </Pressable>
      </View>

      {/* Category Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.catStrip}
        contentContainerStyle={{ gap: 8 }}
      >
        {categoryTabs.map((c) => {
          const active = category === c.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => {
                setCategory(c.id);
                setActiveGroup(null);
                setActivePlaylistId(null);
                setActiveCrateId(null);
              }}
              style={[
                styles.catChip,
                {
                  backgroundColor: active ? theme.accent : theme.surface,
                  borderColor: active ? theme.accent : theme.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? dspThemeTokens.accentText : theme.text,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Breadcrumb & Context Actions */}
      <View style={styles.metaBar}>
        {activeGroup ? (
          <Pressable onPress={() => setActiveGroup(null)}>
            <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 13 }}>
              ← {activeGroup}
            </Text>
          </Pressable>
        ) : activeCrate ? (
          <Pressable onPress={() => setActiveCrateId(null)}>
            <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 13 }}>
              ← {activeCrate.name} ({visibleTracks.length})
            </Text>
          </Pressable>
        ) : activePlaylist ? (
          <View style={styles.rowGap}>
            <Pressable onPress={() => setActivePlaylistId(null)}>
              <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 13 }}>
                ← {activePlaylist.name}
              </Text>
            </Pressable>
            <Pressable onPress={() => setExportedM3u(exportPlaylistM3u8(activePlaylist.id))}>
              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>
                [Export M3U8]
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600' }}>
            {category === 'smart_crates'
              ? `${allCrates.length} smart crates`
              : category === 'playlists'
              ? `${playlists.length} playlists`
              : category === 'bookmarks'
              ? `${bookmarks.length} bookmarks`
              : groupedMode
              ? `${groups.length} groups`
              : `${visibleTracks.length} songs`}
          </Text>
        )}

        {category === 'smart_crates' && !activeCrate ? (
          <Pressable onPress={() => setShowCrateModal(true)}>
            <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '800' }}>+ New Crate</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => runScan(selectedFolders)}>
            <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '800' }}>
              {scanning ? 'Scanning...' : 'Rescan'}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Queue Panic Rewind & Stash Toolbar */}
      {category === 'queue' && (
        <View style={styles.queueBar}>
          <Pressable
            onPress={undoQueue}
            disabled={!canUndoQueue}
            style={[
              styles.smallBtn,
              {
                backgroundColor: theme.surface,
                borderColor: canUndoQueue ? theme.accent : theme.border,
                opacity: canUndoQueue ? 1 : 0.45,
              },
            ]}
          >
            <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 11 }}>
              ↶ Panic Rewind
            </Text>
          </Pressable>
          <Pressable
            onPress={stashQueue}
            style={[styles.smallBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 11 }}>Stash Queue</Text>
          </Pressable>
          {hasStashedQueue && (
            <Pressable
              onPress={restoreStashedQueue}
              style={[styles.smallBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
            >
              <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 11 }}>
                Restore Stash
              </Text>
            </Pressable>
          )}
          <Pressable
            onPress={clearQueue}
            style={[styles.smallBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 11 }}>Clear</Text>
          </Pressable>
        </View>
      )}

      {/* MAIN CONTENT AREA */}
      {scanning ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} size="large" />
        </View>
      ) : category === 'smart_crates' && !activeCrate ? (
        <FlatList
          data={allCrates}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const matches = evaluateSmartCrate(allTracks, item, trackMeta, vibeTagsByTrack);
            const isCustom = customSmartCrates.some((c) => c.id === item.id);
            const ruleSummary = [
              item.vibeTag ? `Vibe: ${item.vibeTag}` : '',
              item.losslessOnly ? 'Lossless Only' : '',
              item.minRating ? `${item.minRating}★+` : '',
              item.maxPlayCount === 0 ? 'Unplayed' : '',
            ]
              .filter(Boolean)
              .join(' • ');

            return (
              <Pressable
                onPress={() => setActiveCrateId(item.id)}
                style={[styles.rowCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <TrackArtwork
                  uri={matches[0]?.uri}
                  artworkUri={matches[0]?.artworkUri}
                  size={46}
                  borderRadius={10}
                  theme={theme}
                  fallbackLabel="★"
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: theme.text }]}>{item.name}</Text>
                  <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {matches.length} songs {ruleSummary ? `• ${ruleSummary}` : ''}
                  </Text>
                </View>
                {isCustom && (
                  <Pressable onPress={() => deleteCustomSmartCrate(item.id)} style={styles.moreBtn}>
                    <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '800' }}>✕</Text>
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />
      ) : category === 'playlists' && !activePlaylist ? (
        <View style={{ flex: 1, gap: 10 }}>
          <View style={styles.topRow}>
            <TextInput
              value={newPlName}
              onChangeText={setNewPlName}
              placeholder="New playlist name..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.searchInput,
                { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text },
              ]}
            />
            <Pressable
              onPress={() => {
                if (!newPlName.trim()) return;
                createPlaylist(newPlName);
                setNewPlName('');
              }}
              style={[styles.iconBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}
            >
              <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800', fontSize: 12 }}>
                + Create
              </Text>
            </Pressable>
          </View>

          <FlatList
            data={playlists}
            keyExtractor={(p) => p.id}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const firstTrack = item.trackIds[0] ? trackById.get(item.trackIds[0]) : undefined;
              return (
                <Pressable
                  onPress={() => setActivePlaylistId(item.id)}
                  style={[styles.rowCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                  <TrackArtwork
                    uri={firstTrack?.uri}
                    artworkUri={firstTrack?.artworkUri}
                    size={46}
                    borderRadius={10}
                    theme={theme}
                    fallbackLabel={item.id === 'pl_favorites' ? '♥' : '♫'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>{item.name}</Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      {item.trackIds.length} {item.trackIds.length === 1 ? 'song' : 'songs'}
                    </Text>
                  </View>
                  {item.id !== 'pl_favorites' && (
                    <Pressable onPress={() => deletePlaylist(item.id)} style={styles.moreBtn}>
                      <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '800' }}>✕</Text>
                    </Pressable>
                  )}
                </Pressable>
              );
            }}
          />
        </View>
      ) : category === 'bookmarks' ? (
        <FlatList
          data={bookmarks}
          keyExtractor={(b) => b.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={{ color: theme.textMuted, textAlign: 'center' }}>
                No bookmarks yet. Tap Bookmark on Now Playing to save timestamps.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={async () => {
                const match = trackById.get(item.trackId);
                if (match) {
                  await playTrackFromList(match, [match], 0);
                  await audioEngine.seekTo(item.positionMs);
                }
              }}
              style={[styles.rowCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>{item.label}</Text>
                <Text style={[styles.rowSub, { color: theme.accent }]}>
                  Jump to {formatDurationMs(item.positionMs)}
                </Text>
              </View>
              <Pressable onPress={() => removeBookmark(item.id)} style={styles.moreBtn}>
                <Text style={{ color: theme.danger, fontWeight: '800' }}>✕</Text>
              </Pressable>
            </Pressable>
          )}
        />
      ) : groupedMode && !activeGroup ? (
        <FlatList
          data={groups}
          keyExtractor={(item) => item.name}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setActiveGroup(item.name)}
              style={[styles.rowCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <TrackArtwork
                uri={item.sample?.uri}
                artworkUri={item.sample?.artworkUri}
                size={46}
                borderRadius={10}
                theme={theme}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                  {item.count} {item.count === 1 ? 'track' : 'tracks'}
                </Text>
              </View>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={visibleTracks}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={{ color: theme.textMuted, textAlign: 'center', lineHeight: 20 }}>
                {category === 'smart_crates'
                  ? 'No tracks match this crate yet. Tap ⋯ on songs to assign Vibe Tags or 5-star ratings.'
                  : category === 'playlists'
                  ? 'This playlist is empty. Tap ⋯ on any song to add it here.'
                  : 'No tracks found. Tap Rescan to load your music library.'}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const isActive = currentTrack?.id === item.id;
            const badge = shortCodec(item.mimeType, item.bitrate);
            const rating = trackMeta[item.id]?.rating ?? 0;
            const vibes = vibeTagsByTrack[item.id] ?? [];
            return (
              <Pressable
                onPress={() => handlePlayTrack(item, index)}
                style={[
                  styles.rowCard,
                  {
                    backgroundColor: isActive ? theme.surfaceAlt : theme.surface,
                    borderColor: isActive ? theme.accent : theme.border,
                  },
                ]}
              >
                <TrackArtwork
                  uri={item.uri}
                  artworkUri={item.artworkUri}
                  size={48}
                  borderRadius={10}
                  theme={theme}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.rowTitle, { color: isActive ? theme.accent : theme.text }]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {item.artist} · {item.album}
                  </Text>
                  <Text style={[styles.metaTag, { color: theme.textMuted }]} numberOfLines={1}>
                    {[
                      badge,
                      rating > 0 ? `${'★'.repeat(rating)}` : '',
                      vibes.length > 0 ? vibes[0] : '',
                      formatDurationMs(item.durationMs),
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </Text>
                </View>

                {category === 'queue' ? (
                  <Pressable onPress={() => removeFromQueue(index)} style={styles.moreBtn}>
                    <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 13 }}>✕</Text>
                  </Pressable>
                ) : activePlaylist ? (
                  <Pressable
                    onPress={() => removeTrackFromPlaylist(activePlaylist.id, item.id)}
                    style={styles.moreBtn}
                  >
                    <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 13 }}>✕</Text>
                  </Pressable>
                ) : (
                  <Pressable onPress={() => setActionTrack(item)} style={styles.moreBtn}>
                    <Text style={{ color: theme.textMuted, fontWeight: '900', fontSize: 18 }}>⋯</Text>
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />
      )}

      {/* Persistent Mini-Player */}
      <MiniPlayerBar />

      {/* Song ⋯ Action Sheet */}
      <TrackActionSheet track={actionTrack} onClose={() => setActionTrack(null)} />

      {/* Custom Smart Crate Builder Modal */}
      <Modal
        visible={showCrateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCrateModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowCrateModal(false)}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>New Smart Vibe Crate</Text>
            <TextInput
              value={crateName}
              onChangeText={setCrateName}
              placeholder="Crate name (e.g. Gym Lossless Bangers)"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.searchInput,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text, flex: 0 },
              ]}
            />

            <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '700' }}>Filter by Vibe Tag:</Text>
            <View style={styles.wrapGrid}>
              {DEFAULT_VIBE_TAGS.map((tag) => {
                const active = crateVibe === tag;
                return (
                  <Pressable
                    key={tag}
                    onPress={() => setCrateVibe(active ? undefined : tag)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: active ? theme.accent : theme.surfaceAlt,
                        borderColor: theme.border,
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
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.wrapGrid}>
              <Pressable
                onPress={() => setCrateLossless((v) => !v)}
                style={[
                  styles.catChip,
                  {
                    backgroundColor: crateLossless ? theme.accentSecondary : theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ color: crateLossless ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                  Lossless Only: {crateLossless ? 'YES' : 'ANY'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setCrateMinRating((r) => (r === 0 ? 4 : r === 4 ? 5 : 0))}
                style={[
                  styles.catChip,
                  {
                    backgroundColor: crateMinRating > 0 ? theme.accentSecondary : theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={{ color: crateMinRating > 0 ? '#FFF' : theme.text, fontSize: 11, fontWeight: '700' }}>
                  Min Rating: {crateMinRating > 0 ? `${crateMinRating}★+` : 'ANY'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  const rule: SmartCrateRule = {
                    id: `crate_custom_${Date.now()}`,
                    name: crateName.trim() || 'Custom Crate',
                    vibeTag: crateVibe,
                    losslessOnly: crateLossless || undefined,
                    minRating: crateMinRating > 0 ? crateMinRating : undefined,
                  };
                  addCustomSmartCrate(rule);
                  setCrateName('');
                  setCrateVibe(undefined);
                  setCrateLossless(false);
                  setCrateMinRating(0);
                  setShowCrateModal(false);
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800' }}>Create Crate</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* M3U8 Export Preview Modal */}
      <Modal
        visible={Boolean(exportedM3u)}
        transparent
        animationType="fade"
        onRequestClose={() => setExportedM3u(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setExportedM3u(null)}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>M3U8 Playlist Export</Text>
            <ScrollView style={{ maxHeight: 260 }}>
              <Text selectable style={{ color: theme.textMuted, fontFamily: 'monospace', fontSize: 11 }}>
                {exportedM3u}
              </Text>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Folder Selection Modal */}
      <Modal
        visible={showFoldersModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowFoldersModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Music Folders</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {folders.map((f) => {
                const checked = selectedFolders.includes(f.path);
                return (
                  <Pressable
                    key={f.path}
                    onPress={() => toggleFolder(f.path)}
                    style={[
                      styles.folderRow,
                      {
                        borderColor: checked ? theme.accent : theme.border,
                        backgroundColor: theme.surfaceAlt,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>
                        {checked ? '☑ ' : '☐ '}
                        {f.name}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }} numberOfLines={1}>
                        {f.path}
                      </Text>
                    </View>
                    <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12 }}>
                      {f.trackCount}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  setShowFoldersModal(false);
                  runScan(selectedFolders);
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={{ color: dspThemeTokens.accentText, fontWeight: '800' }}>Apply & Rescan</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Sort Orders Modal */}
      <Modal
        visible={showSortModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSortModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowSortModal(false)}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.metaBar}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Sort Order</Text>
              <Pressable onPress={() => setReverseSort((r) => !r)}>
                <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12 }}>
                  {reverseSort ? 'Descending ↓' : 'Ascending ↑'}
                </Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 340 }}>
              <View style={styles.wrapGrid}>
                {SORT_ORDERS.map((s) => {
                  const active = sortOrder === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => {
                        setSortOrder(s.id);
                        setShowSortModal(false);
                      }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: active ? theme.accent : theme.surfaceAlt,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? dspThemeTokens.accentText : theme.text,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 14, paddingTop: 10 },
  resumeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
    gap: 10,
  },
  topRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  iconBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  catStrip: { maxHeight: 38, marginBottom: 10 },
  catChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  metaBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  queueBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  smallBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  listContent: { paddingBottom: 12, gap: 8 },
  rowCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowTitle: { fontSize: 14, fontWeight: '800' },
  rowSub: { fontSize: 12, marginTop: 2 },
  metaTag: { fontSize: 10, fontWeight: '700', marginTop: 3, letterSpacing: 0.3 },
  moreBtn: { paddingHorizontal: 8, paddingVertical: 6, justifyContent: 'center', alignItems: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  folderRow: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalActions: { marginTop: 4, alignItems: 'flex-end' },
  primaryBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  wrapGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});