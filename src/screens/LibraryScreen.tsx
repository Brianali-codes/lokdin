// src/screens/LibraryScreen.tsx
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Flame,
  FolderSearch,
  HeartOff,
  Info,
  ListMusic,
  ListPlus,
  ListStart,
  Mic2,
  MoreHorizontal,
  MoreVertical,
  Music2,
  Play,
  Plus,
  Radio,
  Search,
  Settings,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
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
import { loadCachedLibrary } from "../audio/libraryCache";
import type { MusicFolder, ScannedTrack } from '../audio/engineContract';
import { formatDurationMs, splitMultiValueTag } from '../audio/libraryUtils';
import { MOCK_TRACKS } from '../audio/mockLibrary';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { LokdinLogoPlaceholder } from '../components/LokdinLogoPlaceholder';
import { TrackActionSheet } from '../components/TrackActionSheet';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import type { DspThemeTokens } from './DspRackScreen';

interface LibraryScreenProps {
  theme?: Partial<DspThemeTokens>;
  onTrackSelected?: (track: ScannedTrack, queue: ScannedTrack[], index: number) => void;
}

type LibraryFilter = 'all' | 'playlists' | 'artists' | 'albums';

interface DetailCollection {
  title: string;
  subtitle: string;
  kind: 'playlist' | 'artist' | 'album' | 'all_songs';
  tracks: ScannedTrack[];
  coverTrack?: ScannedTrack;
}

const SCREEN_W = Dimensions.get('window').width;
const VAULT_CARD_W = Math.min(296, SCREEN_W - 60);
const DETAIL_ART_SIZE = Math.min(248, SCREEN_W - 116);

const libArtCache = new Map<string, string | null>();

function mockToScannedTrack(m: (typeof MOCK_TRACKS)[number]): ScannedTrack {
  return {
    id: m.uri,
    uri: m.uri,
    path: m.uri.replace(/^file:\/\//, ''),
    folderPath: '',
    title: m.title,
    artist: m.artist,
    album: m.album,
    albumArtist: m.artist,
    trackNumber: 1,
    durationMs: m.durationMs,
    mimeType: m.format,
    isCueTrack: false,
  };
}

export default function LibraryScreen({ onTrackSelected }: LibraryScreenProps) {
  const router = useRouter();
  const {
    theme,
    allTracks,
    setAllTracks,
    currentTrack,
    playTrackFromList,
    playNext,
    addToQueue,
    playlists,
    toggleFavorite,
    trackMeta,
    stats,
  } = useLokdinApp();

  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [detail, setDetail] = useState<DetailCollection | null>(null);
  const [detailQuery, setDetailQuery] = useState('');
  const [showDetailSearch, setShowDetailSearch] = useState(false);
  const [sortAsc, setSortAsc] = useState(true);

  const [folders, setFolders] = useState<MusicFolder[]>([]);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [showFoldersModal, setShowFoldersModal] = useState(false);

  const [ambientUri, setAmbientUri] = useState<string | null>(currentTrack?.artworkUri ?? null);
  const [menuTrack, setMenuTrack] = useState<ScannedTrack | null>(null);
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<ScannedTrack | null>(null);

  const displayTracks = useMemo(
    () => (allTracks.length > 0 ? allTracks : MOCK_TRACKS.map(mockToScannedTrack)),
    [allTracks]
  );

  const trackById = useMemo(
    () => new Map(displayTracks.map((t) => [t.id, t])),
    [displayTracks]
  );

  const favIds = useMemo(
    () => new Set(playlists.find((p) => p.id === 'pl_favorites')?.trackIds ?? []),
    [playlists]
  );

  // Ambient wash matches currently playing track (or detail cover when inside a collection)
  const washSource = detail?.coverTrack ?? currentTrack;
  useEffect(() => {
    if (washSource?.artworkUri) {
      setAmbientUri(washSource.artworkUri);
      return;
    }
    const uri = washSource?.uri;
    if (!uri) {
      setAmbientUri(null);
      return;
    }
    if (libArtCache.has(uri)) {
      setAmbientUri(libArtCache.get(uri) ?? null);
      return;
    }
    let active = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        const dataUri = b64 ? `data:image/jpeg;base64,${b64}` : null;
        libArtCache.set(uri, dataUri);
        if (active) setAmbientUri(dataUri);
      })
      .catch(() => {
        if (active) setAmbientUri(null);
      });
    return () => {
      active = false;
    };
  }, [washSource?.uri, washSource?.artworkUri]);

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
    if (allTracks.length === 0) { loadCachedLibrary().then((c) => { if (!c || c.length === 0) runScan([]); else setAllTracks(c); }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const artistGroups = useMemo(() => {
    const map = new Map<string, ScannedTrack[]>();
    for (const t of displayTracks) {
      for (const artist of splitMultiValueTag(t.artist)) {
        const list = map.get(artist);
        if (list) list.push(t);
        else map.set(artist, [t]);
      }
    }
    return Array.from(map.entries())
      .map(([name, tracks]) => ({ name, tracks, cover: tracks[0] }))
      .sort((a, b) => b.tracks.length - a.tracks.length);
  }, [displayTracks]);

  const albumGroups = useMemo(() => {
    const map = new Map<string, ScannedTrack[]>();
    for (const t of displayTracks) {
      const key = t.album || 'Singles';
      const list = map.get(key);
      if (list) list.push(t);
      else map.set(key, [t]);
    }
    return Array.from(map.entries())
      .map(([name, tracks]) => ({
        name,
        artist: tracks[0]?.artist ?? '',
        tracks,
        cover: tracks[0],
      }))
      .sort((a, b) => b.tracks.length - a.tracks.length);
  }, [displayTracks]);

  const recentlyAdded = useMemo(
    () => [...displayTracks].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0)),
    [displayTracks]
  );

  const mostPlayed = useMemo(
    () =>
      [...displayTracks].sort(
        (a, b) => (trackMeta[b.id]?.playCount ?? 0) - (trackMeta[a.id]?.playCount ?? 0)
      ),
    [displayTracks, trackMeta]
  );

  const totalLibraryMins = useMemo(() => {
    const ms = displayTracks.reduce((acc, t) => acc + (t.durationMs || 0), 0);
    return Math.max(1, Math.round(ms / 60000));
  }, [displayTracks]);

  const totalPlays = useMemo(
    () => Object.values(trackMeta).reduce((acc, m) => acc + (m.playCount ?? 0), 0),
    [trackMeta]
  );

  const listenMins = Math.round(stats.totalListenSeconds / 60);

  const handlePlayTrack = useCallback(
    async (track: ScannedTrack, list: ScannedTrack[], index: number) => {
      hapticTap();
      await playTrackFromList(track, list, index);
      onTrackSelected?.(track, list, index);
      router.push('/player');
    },
    [playTrackFromList, onTrackSelected, router]
  );

  const handleShuffleLibrary = useCallback(async () => {
    if (displayTracks.length === 0) return;
    hapticMedium();
    const shuffled = [...displayTracks].sort(() => Math.random() - 0.5);
    await handlePlayTrack(shuffled[0], shuffled, 0);
  }, [displayTracks, handlePlayTrack]);

  const detailFilteredTracks = useMemo(() => {
    if (!detail) return [];
    const q = detailQuery.trim().toLowerCase();
    let list = detail.tracks;
    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      );
    }
    return sortAsc ? list : [...list].reverse();
  }, [detail, detailQuery, sortAsc]);

  const detailTotalMins = useMemo(() => {
    if (!detail) return 0;
    const ms = detail.tracks.reduce((acc, t) => acc + (t.durationMs || 0), 0);
    return Math.max(1, Math.round(ms / 60000));
  }, [detail]);

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#000000';
  const hairlineCol = theme.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';

  const renderContextMenu = () => (
    <>
      <BitChordContextMenu
        visible={Boolean(menuTrack)}
        onClose={() => setMenuTrack(null)}
        topActions={
          menuTrack
            ? [
                {
                  label: favIds.has(menuTrack.id) ? 'Liked' : 'Like',
                  Icon: Star,
                  active: favIds.has(menuTrack.id),
                  onPress: () => toggleFavorite(menuTrack.id),
                },
                {
                  label: 'Skip',
                  Icon: HeartOff,
                  onPress: () => {},
                },
                {
                  label: 'Info',
                  Icon: Share2,
                  onPress: () => router.push('/lyrics'),
                },
              ]
            : []
        }
        items={
          menuTrack
            ? [
                {
                  label: 'Add to playlist',
                  Icon: ListMusic,
                  onPress: () => setPlaylistTargetTrack(menuTrack),
                },
                {
                  label: 'Start radio',
                  Icon: Radio,
                  dividerAbove: true,
                  onPress: () => {
                    const idx = displayTracks.findIndex((t) => t.id === menuTrack.id);
                    handlePlayTrack(menuTrack, displayTracks, Math.max(0, idx));
                  },
                },
                {
                  label: 'Play next',
                  Icon: ListStart,
                  onPress: () => playNext(menuTrack),
                },
                {
                  label: 'Add to queue',
                  Icon: ListPlus,
                  onPress: () => addToQueue(menuTrack),
                },
                {
                  label: 'Open album',
                  sublabel: menuTrack.album,
                  Icon: Disc3,
                  dividerAbove: true,
                  onPress: () => {
                    const alb = albumGroups.find(
                      (a) => a.name === (menuTrack.album || 'Singles')
                    );
                    if (alb) {
                      setDetail({
                        title: alb.name,
                        subtitle: alb.artist,
                        kind: 'album',
                        tracks: alb.tracks,
                        coverTrack: alb.cover,
                      });
                    }
                  },
                },
                {
                  label: 'Open artist',
                  sublabel: menuTrack.artist,
                  Icon: Mic2,
                  onPress: () => {
                    const art = artistGroups.find(
                      (a) => a.name === splitMultiValueTag(menuTrack.artist)[0]
                    );
                    if (art) {
                      setDetail({
                        title: art.name,
                        subtitle: `${art.tracks.length} songs`,
                        kind: 'artist',
                        tracks: art.tracks,
                        coverTrack: art.cover,
                      });
                    }
                  },
                },
                {
                  label: 'Song Info',
                  Icon: Info,
                  onPress: () => router.push('/lyrics'),
                },
              ]
            : []
        }
      />
      <TrackActionSheet
        track={playlistTargetTrack}
        onClose={() => setPlaylistTargetTrack(null)}
      />
    </>
  );

  // =========================================================================
  // COLLECTION DETAIL VIEW (Matches Home/Player Ambient Wash)
  // =========================================================================
  if (detail) {
    return (
      <View style={[styles.root, { backgroundColor: theme.bg }]}>
        <View pointerEvents="none" style={styles.ambientWrap}>
          {ambientUri ? (
            <Image
              source={{ uri: ambientUri }}
              style={[StyleSheet.absoluteFill, { opacity: theme.isLight ? 0.22 : 0.36 }]}
              contentFit="cover"
              blurRadius={65}
              transition={400}
            />
          ) : (
            <LinearGradient
              colors={[`${theme.accent}30`, 'transparent']}
              style={StyleSheet.absoluteFill}
            />
          )}
          <LinearGradient
            colors={['transparent', theme.bg]}
            locations={[0.15, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>

        <View style={styles.detailTopBar}>
          <Pressable
            onPress={() => {
              hapticTap();
              setDetail(null);
              setShowDetailSearch(false);
              setDetailQuery('');
            }}
            style={[
              styles.detailCircleBtn,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <ChevronLeft size={22} color={theme.text} strokeWidth={2.2} />
          </Pressable>

          <View
            style={[
              styles.detailRightCapsule,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <Pressable
              onPress={() => {
                hapticTap();
                setShowDetailSearch((s) => !s);
              }}
              style={styles.detailCapsuleBtn}
            >
              {showDetailSearch ? (
                <X size={18} color={theme.text} />
              ) : (
                <Search size={18} color={theme.text} />
              )}
            </Pressable>
            <Pressable
              onPress={() => {
                hapticSnap();
                setSortAsc((s) => !s);
              }}
              style={styles.detailCapsuleBtn}
            >
              <ArrowUpDown size={18} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => {
                hapticTap();
                if (detailFilteredTracks[0]) setMenuTrack(detailFilteredTracks[0]);
              }}
              style={styles.detailCapsuleBtn}
            >
              <MoreHorizontal size={19} color={theme.text} />
            </Pressable>
          </View>
        </View>

        {showDetailSearch && (
          <TextInput
            value={detailQuery}
            onChangeText={setDetailQuery}
            placeholder={`Search in ${detail.title}...`}
            placeholderTextColor={theme.textMuted}
            autoFocus
            style={[
              styles.detailSearchInput,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />
        )}

        <FlatList
          data={detailFilteredTracks}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 165 }}
          ListHeaderComponent={
            <View style={styles.detailHeader}>
              <View style={[styles.detailArtFrame, { borderColor: theme.border }]}>
                {detail.coverTrack ? (
                  <TrackArtwork
                    uri={detail.coverTrack.uri}
                    artworkUri={detail.coverTrack.artworkUri}
                    size={DETAIL_ART_SIZE}
                    borderRadius={22}
                    theme={theme}
                  />
                ) : (
                  <View
                    style={[
                      styles.placeholderSquare,
                      {
                        width: DETAIL_ART_SIZE,
                        height: DETAIL_ART_SIZE,
                        backgroundColor: theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  />
                )}
              </View>

              <Text
                style={[styles.detailTitle, { color: theme.text, fontFamily: theme.fontFamily }]}
                numberOfLines={2}
              >
                {detail.title}
              </Text>
              <Text style={[styles.detailSubtitle, { color: theme.textMuted }]}>
                {detail.subtitle}
              </Text>
              <Text style={[styles.detailMeta, { color: theme.textMuted }]}>
                {detail.tracks.length} Tracks · {detailTotalMins} min
              </Text>

              <View style={styles.detailActionRow}>
                <Pressable
                  onPress={() => {
                    if (detailFilteredTracks.length === 0) return;
                    hapticMedium();
                    const shuffled = [...detailFilteredTracks].sort(() => Math.random() - 0.5);
                    handlePlayTrack(shuffled[0], shuffled, 0);
                  }}
                  style={[
                    styles.detailActionCircle,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Shuffle size={20} color={theme.text} strokeWidth={2.1} />
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (detailFilteredTracks.length === 0) return;
                    hapticMedium();
                    handlePlayTrack(detailFilteredTracks[0], detailFilteredTracks, 0);
                  }}
                  style={[styles.primaryPlayPill, { backgroundColor: activePillBg }]}
                >
                  <Play size={18} color={activePillText} fill={activePillText} />
                  <Text style={[styles.primaryPlayPillText, { color: activePillText }]}>Play</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    hapticTap();
                    if (detailFilteredTracks[0]) addToQueue(detailFilteredTracks[0]);
                  }}
                  style={[
                    styles.detailActionCircle,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Plus size={22} color={theme.text} strokeWidth={2} />
                </Pressable>
              </View>
            </View>
          }
          renderItem={({ item, index }) => {
            const active = currentTrack?.id === item.id;
            return (
              <Pressable
                onPress={() => handlePlayTrack(item, detailFilteredTracks, index)}
                onLongPress={() => {
                  hapticMedium();
                  setMenuTrack(item);
                }}
                style={[styles.hairlineRow, { borderBottomColor: hairlineCol }]}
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
                    style={[
                      styles.rowTitle,
                      { color: active ? theme.accent : theme.text },
                    ]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text style={[styles.rowSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {item.artist}
                  </Text>
                </View>
                <Text style={[styles.rowDuration, { color: theme.textMuted }]}>
                  {formatDurationMs(item.durationMs)}
                </Text>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    hapticTap();
                    setMenuTrack(item);
                  }}
                  style={styles.rowMoreBtn}
                >
                  <MoreVertical size={18} color={theme.textMuted} />
                </Pressable>
              </Pressable>
            );
          }}
        />

        {renderContextMenu()}
      </View>
    );
  }

  // =========================================================================
  // LOKDIN LIBRARY SCREEN (Home-Matched Ambient Vibe & Vault Grid)
  // =========================================================================
  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Ambient Artwork Wash (Matches Home) */}
      <View pointerEvents="none" style={styles.ambientWrap}>
        {ambientUri ? (
          <Image
            source={{ uri: ambientUri }}
            style={[StyleSheet.absoluteFill, { opacity: theme.isLight ? 0.18 : 0.28 }]}
            contentFit="cover"
            blurRadius={65}
            transition={500}
          />
        ) : (
          <LinearGradient
            colors={[`${theme.accent}2C`, 'transparent']}
            start={{ x: 0.15, y: 0 }}
            end={{ x: 0.85, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
        <LinearGradient
          colors={['transparent', theme.bg]}
          locations={[0.12, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
        {/* TOP HEADER: Library Title + Count (Left) & [Equalizer | Settings] Capsule (Right) */}
        <View style={styles.topHeader}>
          <View>
            <Text style={[styles.subEyebrow, { color: theme.textMuted }]}>
              {displayTracks.length} songs · {Math.max(1, Math.round(totalLibraryMins / 60))}h
            </Text>
            <Text style={[styles.pageTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
              Library
            </Text>
          </View>

          <View
            style={[
              styles.headerCapsule,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <Pressable
              onPress={() => {
                hapticTap();
                router.push('/dsp');
              }}
              style={styles.capsuleIconBtn}
            >
              <SlidersHorizontal size={18} color={theme.text} strokeWidth={2.1} />
            </Pressable>
            <View style={[styles.capsuleDivider, { backgroundColor: theme.border }]} />
            <Pressable
              onPress={() => {
                hapticTap();
                router.push('/lyrics');
              }}
              style={styles.capsuleIconBtn}
            >
              <Settings size={18} color={theme.text} strokeWidth={2.1} />
            </Pressable>
          </View>
        </View>

        {/* SHUFFLE + FILTER PILLS */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPillsRow}
        >
          <Pressable
            onPress={handleShuffleLibrary}
            style={[
              styles.shufflePill,
              { backgroundColor: `${theme.accent}22`, borderColor: `${theme.accent}66` },
            ]}
          >
            <Shuffle size={13} color={theme.accent} strokeWidth={2.5} />
            <Text style={[styles.shufflePillText, { color: theme.accent }]}>Shuffle</Text>
          </Pressable>

          {(
            [
              { id: 'all', label: 'All' },
              { id: 'playlists', label: 'Playlists' },
              { id: 'artists', label: 'Artists' },
              { id: 'albums', label: 'Albums' },
            ] as { id: LibraryFilter; label: string }[]
          ).map((f) => {
            const active = filter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => {
                  hapticSnap();
                  setFilter(f.id);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? activePillBg : theme.surfaceAlt,
                    borderColor: active ? activePillBg : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: active ? activePillText : theme.text },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* 2x2 QUICK-ACCESS VAULT GRID (Lokdin-Original) */}
        <View style={styles.vaultGrid}>
          <Pressable
            onPress={() => {
              hapticTap();
              setDetail({
                title: 'All Songs',
                subtitle: `${displayTracks.length} songs`,
                kind: 'all_songs',
                tracks: displayTracks,
                coverTrack: displayTracks[0],
              });
            }}
            style={[
              styles.vaultTile,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <View style={[styles.vaultIconBadge, { backgroundColor: `${theme.accent}20` }]}>
              <Music2 size={17} color={theme.accent} strokeWidth={2.2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.vaultTileTitle, { color: theme.text }]}>All Songs</Text>
              <Text style={[styles.vaultTileSub, { color: theme.textMuted }]}>
                {displayTracks.length} tracks
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticTap();
              setShowFoldersModal(true);
            }}
            style={[
              styles.vaultTile,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <View style={[styles.vaultIconBadge, { backgroundColor: `${theme.accentSecondary}22` }]}>
              {scanning ? (
                <ActivityIndicator size="small" color={theme.accentSecondary} />
              ) : (
                <FolderSearch size={17} color={theme.accentSecondary} strokeWidth={2.2} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.vaultTileTitle, { color: theme.text }]}>Folders</Text>
              <Text style={[styles.vaultTileSub, { color: theme.textMuted }]}>
                {folders.length > 0 ? `${folders.length} folders` : 'Scan storage'}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticTap();
              setDetail({
                title: 'Recently Added',
                subtitle: 'Newest in your library',
                kind: 'all_songs',
                tracks: recentlyAdded.slice(0, 40),
                coverTrack: recentlyAdded[0],
              });
            }}
            style={[
              styles.vaultTile,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <View style={[styles.vaultIconBadge, { backgroundColor: `${theme.accent}18` }]}>
              <Clock size={17} color={theme.text} strokeWidth={2.1} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.vaultTileTitle, { color: theme.text }]}>Recent</Text>
              <Text style={[styles.vaultTileSub, { color: theme.textMuted }]}>
                Latest songs
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticTap();
              setDetail({
                title: 'Most Played',
                subtitle: 'Your heavy rotation',
                kind: 'all_songs',
                tracks: mostPlayed.slice(0, 40),
                coverTrack: mostPlayed[0],
              });
            }}
            style={[
              styles.vaultTile,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <View style={[styles.vaultIconBadge, { backgroundColor: `${theme.accent}18` }]}>
              <Flame size={17} color={theme.accent} strokeWidth={2.1} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.vaultTileTitle, { color: theme.text }]}>Top Played</Text>
              <Text style={[styles.vaultTileSub, { color: theme.textMuted }]}>
                {totalPlays} plays
              </Text>
            </View>
          </Pressable>
        </View>

        {/* LOKDIN LIQUID GLASS VAULT & PULSE CARDS */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.vaultCardsScroll}
        >
          <Pressable onPress={() => router.push('/lyrics')}>
            <LiquidGlassSurface
              radius={22}
              style={{ width: VAULT_CARD_W }}
              contentStyle={styles.vaultGlassCard}
            >
              <View style={styles.vaultCardTop}>
                <Text style={[styles.vaultEyebrow, { color: theme.textMuted }]}>
                  LISTENING PULSE
                </Text>
                <LokdinLogoPlaceholder size={22} color={theme.text} />
              </View>

              <View style={styles.vaultMetricRow}>
                <Text style={[styles.vaultBigNum, { color: theme.text }]}>{listenMins}</Text>
                <Text style={[styles.vaultUnit, { color: theme.textMuted }]}>min listened</Text>
              </View>

              <View style={styles.vaultCardFoot}>
                <Text style={[styles.vaultFootText, { color: theme.textMuted }]}>
                  {stats.currentStreakDays || 1}d streak · {totalPlays} plays
                </Text>
                <ChevronRight size={15} color={theme.accent} />
              </View>
            </LiquidGlassSurface>
          </Pressable>

          <Pressable onPress={() => router.push('/dsp')}>
            <LiquidGlassSurface
              radius={22}
              style={{ width: VAULT_CARD_W }}
              contentStyle={styles.vaultGlassCard}
            >
              <View style={styles.vaultCardTop}>
                <Text style={[styles.vaultEyebrow, { color: theme.textMuted }]}>
                  SOUND COLLECTION
                </Text>
                <SlidersHorizontal size={18} color={theme.accent} />
              </View>

              <View style={styles.vaultMetricRow}>
                <Text style={[styles.vaultBigNum, { color: theme.text }]}>
                  {albumGroups.length}
                </Text>
                <Text style={[styles.vaultUnit, { color: theme.textMuted }]}>
                  albums · {artistGroups.length} artists
                </Text>
              </View>

              <View style={styles.vaultCardFoot}>
                <Text style={[styles.vaultFootText, { color: theme.accent }]}>
                  Open Studio Equalizer
                </Text>
                <ChevronRight size={15} color={theme.accent} />
              </View>
            </LiquidGlassSurface>
          </Pressable>
        </ScrollView>

        {/* PLAYLISTS SHELF */}
        {(filter === 'all' || filter === 'playlists') && (
          <View style={styles.shelfSection}>
            <View style={styles.shelfHeader}>
              <Text style={[styles.shelfTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
                Playlists
              </Text>
              <Pressable onPress={() => router.push('/playlists')} style={styles.showAllBtn}>
                <Text style={[styles.showAllText, { color: theme.textMuted }]}>Show all</Text>
                <ChevronRight size={15} color={theme.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.shelfScroll}
            >
              {playlists.map((pl) => {
                const tracks = pl.trackIds
                  .map((id) => trackById.get(id))
                  .filter((t): t is ScannedTrack => Boolean(t));
                const cover = tracks[0];
                return (
                  <Pressable
                    key={pl.id}
                    onPress={() => {
                      hapticTap();
                      setDetail({
                        title: pl.name,
                        subtitle: `${tracks.length} songs`,
                        kind: 'playlist',
                        tracks,
                        coverTrack: cover,
                      });
                    }}
                    style={styles.shelfCard}
                  >
                    <View style={styles.cardArtWrap}>
                      {cover ? (
                        <TrackArtwork
                          uri={cover.uri}
                          artworkUri={cover.artworkUri}
                          size={152}
                          borderRadius={16}
                          theme={theme}
                        />
                      ) : (
                        <View
                          style={[
                            styles.placeholderSquare,
                            {
                              width: 152,
                              height: 152,
                              backgroundColor: theme.surfaceAlt,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          {pl.id === 'pl_favorites' ? (
                            <Star size={32} color={theme.textMuted} />
                          ) : (
                            <ListMusic size={32} color={theme.textMuted} />
                          )}
                        </View>
                      )}
                      {tracks.length > 0 && (
                        <View style={styles.cornerPlayBadge}>
                          <Play size={12} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 1 }} />
                        </View>
                      )}
                    </View>
                    <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>
                      {pl.name}
                    </Text>
                    <Text style={[styles.cardSub, { color: theme.textMuted }]} numberOfLines={1}>
                      {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* ARTISTS SHELF (Circular Rings Matching Home) */}
        {(filter === 'all' || filter === 'artists') && (
          <View style={styles.shelfSection}>
            <View style={styles.shelfHeader}>
              <Text style={[styles.shelfTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
                Artists
              </Text>
              <Text style={[styles.showAllText, { color: theme.textMuted }]}>
                {artistGroups.length}
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.shelfScroll}
            >
              {artistGroups.slice(0, 14).map((art) => (
                <Pressable
                  key={art.name}
                  onPress={() => {
                    hapticTap();
                    setDetail({
                      title: art.name,
                      subtitle: `${art.tracks.length} songs`,
                      kind: 'artist',
                      tracks: art.tracks,
                      coverTrack: art.cover,
                    });
                  }}
                  style={styles.artistCard}
                >
                  <View style={[styles.artistRing, { borderColor: theme.border }]}>
                    <TrackArtwork
                      uri={art.cover?.uri}
                      artworkUri={art.cover?.artworkUri}
                      size={112}
                      borderRadius={56}
                      theme={theme}
                    />
                  </View>
                  <Text style={[styles.artistName, { color: theme.text }]} numberOfLines={1}>
                    {art.name}
                  </Text>
                  <Text style={[styles.artistSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {art.tracks.length} {art.tracks.length === 1 ? 'song' : 'songs'}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* ALBUMS SHELF */}
        {(filter === 'all' || filter === 'albums') && (
          <View style={styles.shelfSection}>
            <View style={styles.shelfHeader}>
              <Text style={[styles.shelfTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
                Albums
              </Text>
              <Text style={[styles.showAllText, { color: theme.textMuted }]}>
                {albumGroups.length}
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.shelfScroll}
            >
              {albumGroups.slice(0, 14).map((alb) => (
                <Pressable
                  key={alb.name}
                  onPress={() => {
                    hapticTap();
                    setDetail({
                      title: alb.name,
                      subtitle: alb.artist,
                      kind: 'album',
                      tracks: alb.tracks,
                      coverTrack: alb.cover,
                    });
                  }}
                  style={styles.shelfCard}
                >
                  <TrackArtwork
                    uri={alb.cover?.uri}
                    artworkUri={alb.cover?.artworkUri}
                    size={152}
                    borderRadius={16}
                    theme={theme}
                  />
                  <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>
                    {alb.name}
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {alb.artist}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>

      {/* Folders Scanner Modal */}
      <Modal
        visible={showFoldersModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowFoldersModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowFoldersModal(false)}>
          <Pressable onPress={(e) => e.stopPropagation()}>
            <LiquidGlassSurface radius={26} contentStyle={styles.modalCard}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Music Folders</Text>
              <ScrollView style={{ maxHeight: 280 }}>
                {folders.length === 0 ? (
                  <Text style={{ color: theme.textMuted, fontSize: 13, paddingVertical: 12 }}>
                    Tap Scan below to discover audio folders on your device.
                  </Text>
                ) : (
                  folders.map((f) => {
                    const checked = selectedFolders.includes(f.path);
                    return (
                      <Pressable
                        key={f.path}
                        onPress={() => {
                          hapticSnap();
                          setSelectedFolders((prev) =>
                            prev.includes(f.path)
                              ? prev.filter((p) => p !== f.path)
                              : [...prev, f.path]
                          );
                        }}
                        style={[
                          styles.folderRow,
                          {
                            backgroundColor: theme.surfaceAlt,
                            borderColor: checked ? theme.accent : 'transparent',
                          },
                        ]}
                      >
                        <Text
                          style={{ color: theme.text, fontWeight: '600', flex: 1 }}
                          numberOfLines={1}
                        >
                          {checked ? '✓ ' : ''}
                          {f.name}
                        </Text>
                        <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>
                          {f.trackCount}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
              <Pressable
                onPress={() => {
                  hapticMedium();
                  setShowFoldersModal(false);
                  runScan(selectedFolders);
                }}
                style={[styles.whiteModalBtn, { backgroundColor: activePillBg }]}
              >
                <Text style={{ color: activePillText, fontWeight: '800', fontSize: 14 }}>
                  Apply & Scan Library
                </Text>
              </Pressable>
            </LiquidGlassSurface>
          </Pressable>
        </Pressable>
      </Modal>

      {renderContextMenu()}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  ambientWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 270,
    overflow: 'hidden',
  },
  scrollBody: { paddingTop: 10, paddingBottom: 165, gap: 20 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  subEyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  pageTitle: { fontSize: 28, fontWeight: '900', letterSpacing: -0.5, marginTop: -2 },
  headerCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 4,
    height: 40,
  },
  capsuleIconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  capsuleDivider: { width: 1, height: 18 },
  filterPillsRow: { paddingHorizontal: 16, gap: 8 },
  shufflePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  shufflePillText: { fontSize: 13, fontWeight: '800' },
  filterPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 17,
    paddingVertical: 9,
  },
  filterPillText: { fontSize: 13, fontWeight: '700' },

  /* 2x2 Quick-Access Vault Grid */
  vaultGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 16,
  },
  vaultTile: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 1,
    borderRadius: 16,
    padding: 11,
  },
  vaultIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vaultTileTitle: { fontSize: 13.5, fontWeight: '800' },
  vaultTileSub: { fontSize: 11, fontWeight: '500', marginTop: 1 },

  /* Liquid Glass Vault & Pulse Cards */
  vaultCardsScroll: { paddingHorizontal: 16, gap: 12 },
  vaultGlassCard: {
    padding: 16,
    height: 134,
    justifyContent: 'space-between',
  },
  vaultCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  vaultEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  vaultMetricRow: { flexDirection: 'row', alignItems: 'baseline', gap: 7 },
  vaultBigNum: { fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  vaultUnit: { fontSize: 12, fontWeight: '600' },
  vaultCardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  vaultFootText: { fontSize: 12, fontWeight: '700' },

  /* Horizontal Shelves */
  shelfSection: { gap: 12 },
  shelfHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  shelfTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  showAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  showAllText: { fontSize: 12.5, fontWeight: '600' },
  shelfScroll: { paddingHorizontal: 16, gap: 14 },
  shelfCard: { width: 152, gap: 6 },
  cardArtWrap: { width: 152, height: 152, position: 'relative' },
  cornerPlayBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(12,12,15,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderSquare: {
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardName: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  cardSub: { fontSize: 12, marginTop: -2 },
  artistCard: { width: 118, alignItems: 'center', gap: 6 },
  artistRing: { padding: 3, borderRadius: 62, borderWidth: 1 },
  artistName: { fontSize: 13.5, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  artistSub: { fontSize: 11.5, fontWeight: '500', marginTop: -3 },

  /* Detail View */
  detailTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  detailCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailRightCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    height: 42,
    gap: 4,
  },
  detailCapsuleBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  detailSearchInput: {
    marginHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
  },
  detailHeader: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 22,
    gap: 4,
  },
  detailArtFrame: { borderRadius: 22, overflow: 'hidden', borderWidth: 1, marginBottom: 14 },
  detailTitle: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  detailSubtitle: { fontSize: 15, fontWeight: '500' },
  detailMeta: { fontSize: 12, marginTop: 2, marginBottom: 16 },
  detailActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    width: '100%',
  },
  detailActionCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPlayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    paddingHorizontal: 52,
    borderRadius: 25,
  },
  primaryPlayPillText: { fontSize: 15, fontWeight: '700' },
  hairlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowSub: { fontSize: 13, marginTop: 2 },
  rowDuration: { fontSize: 12, marginRight: 2 },
  rowMoreBtn: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalCard: { padding: 18, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  folderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  whiteModalBtn: { borderRadius: 999, paddingVertical: 13, alignItems: 'center' },
});