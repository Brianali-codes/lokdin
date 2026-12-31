// src/app/index.tsx
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  ChevronRight,
  Download,
  Info,
  ListPlus,
  ListStart,
  MoreVertical,
  Play,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Star,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { audioEngine } from '../audio/engine';
import type { ScannedTrack } from '../audio/engineContract';
import { splitMultiValueTag } from '../audio/libraryUtils';
import { MOCK_TRACKS } from '../audio/mockLibrary';
import { BitChordContextMenu } from '../components/BitChordContextMenu';
import { LokdinLogoPlaceholder } from '../components/LokdinLogoPlaceholder';
import { ONBOARDING_FLAG_FILE, OnboardingModal } from '../components/OnboardingModal';
import { TrackArtwork } from '../components/TrackArtwork';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import {
  checkForAppUpdate,
  openUpdateDownload,
  type UpdateCheckResult,
} from '../utils/updateChecker';

const SCREEN_W = Dimensions.get('window').width;
const HERO_CARD_W = Math.min(238, Math.round(SCREEN_W * 0.5));
const MIX_COL_W = Math.min(340, SCREEN_W - 44);

type HomePill = 'all' | 'recent' | 'favorites' | 'most_played' | 'unplayed';

const HOME_PILLS: { id: HomePill; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'recent', label: 'Recent' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'most_played', label: 'Most Played' },
  { id: 'unplayed', label: 'Unplayed' },
];

const chameleonArtCache = new Map<string, string | null>();

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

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

export default function LokdinHomeScreen() {
  const router = useRouter();
  const {
    theme,
    allTracks,
    currentTrack,
    playTrackFromList,
    playNext,
    addToQueue,
    playlists,
    toggleFavorite,
    trackMeta,
  } = useLokdinApp();

  const [activePill, setActivePill] = useState<HomePill>('all');
  const [chameleonUri, setChameleonUri] = useState<string | null>(
    currentTrack?.artworkUri ?? null
  );
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [menuTrack, setMenuTrack] = useState<ScannedTrack | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  const displayTracks = useMemo(
    () => (allTracks.length > 0 ? allTracks : MOCK_TRACKS.map(mockToScannedTrack)),
    [allTracks]
  );

  useEffect(() => {
    let active = true;
    audioEngine
      .readAppFile(ONBOARDING_FLAG_FILE)
      .then((val) => {
        if (active && val !== '1') setShowOnboarding(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (currentTrack?.artworkUri) {
      setChameleonUri(currentTrack.artworkUri);
      return;
    }
    const uri = currentTrack?.uri;
    if (!uri) {
      setChameleonUri(null);
      return;
    }
    if (chameleonArtCache.has(uri)) {
      setChameleonUri(chameleonArtCache.get(uri) ?? null);
      return;
    }
    let active = true;
    audioEngine
      .getEmbeddedArtworkBase64(uri)
      .then((b64) => {
        const dataUri = b64 ? `data:image/jpeg;base64,${b64}` : null;
        chameleonArtCache.set(uri, dataUri);
        if (active) setChameleonUri(dataUri);
      })
      .catch(() => {
        if (active) setChameleonUri(null);
      });
    return () => {
      active = false;
    };
  }, [currentTrack?.uri, currentTrack?.artworkUri]);

  useEffect(() => {
    checkForAppUpdate().then(setUpdateInfo).catch(() => {});
  }, []);

  const favIds = useMemo(
    () => new Set(playlists.find((p) => p.id === 'pl_favorites')?.trackIds ?? []),
    [playlists]
  );

  // Pool tailored by the active Home pill
  const pillTracks = useMemo(() => {
    if (activePill === 'recent') {
      return [...displayTracks].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
    }
    if (activePill === 'favorites') {
      const liked = displayTracks.filter((t) => favIds.has(t.id));
      return liked.length > 0 ? liked : displayTracks;
    }
    if (activePill === 'most_played') {
      return [...displayTracks].sort(
        (a, b) => (trackMeta[b.id]?.playCount ?? 0) - (trackMeta[a.id]?.playCount ?? 0)
      );
    }
    if (activePill === 'unplayed') {
      const unplayed = displayTracks.filter((t) => (trackMeta[t.id]?.playCount ?? 0) === 0);
      return unplayed.length > 0 ? unplayed : displayTracks;
    }
    return displayTracks;
  }, [activePill, displayTracks, favIds, trackMeta]);

  // Compact 2x2 Jump Back In grid
  const jumpBackTracks = useMemo(() => {
    return [...pillTracks]
      .sort((a, b) => (trackMeta[b.id]?.lastPlayedAt ?? 0) - (trackMeta[a.id]?.lastPlayedAt ?? 0))
      .slice(0, 4);
  }, [pillTracks, trackMeta]);

  // 1. New Songs (or active pill spotlight)
  const spotlightTracks = useMemo(() => {
    if (activePill === 'all') {
      return [...displayTracks]
        .sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0))
        .slice(0, 8);
    }
    return pillTracks.slice(0, 8);
  }, [activePill, displayTracks, pillTracks]);

  const spotlightHeading = useMemo(() => {
    if (activePill === 'recent') return 'Recently Added';
    if (activePill === 'favorites') return 'Your Favorites';
    if (activePill === 'most_played') return 'Most Played';
    if (activePill === 'unplayed') return 'Unplayed Tracks';
    return 'New Songs';
  }, [activePill]);

  // 2. Favorites
  const favoriteTracks = useMemo(() => {
    const liked = displayTracks.filter((t) => favIds.has(t.id));
    if (liked.length > 0) return liked.slice(0, 12);
    return [...displayTracks]
      .sort((a, b) => (trackMeta[b.id]?.playCount ?? 0) - (trackMeta[a.id]?.playCount ?? 0))
      .slice(0, 10);
  }, [displayTracks, favIds, trackMeta]);

  const hasLikedSongs = useMemo(
    () => displayTracks.some((t) => favIds.has(t.id)),
    [displayTracks, favIds]
  );

  // 3. Albums
  const albumGroups = useMemo(() => {
    const map = new Map<
      string,
      { album: string; artist: string; cover: ScannedTrack; tracks: ScannedTrack[] }
    >();
    for (const t of pillTracks) {
      const key = t.album || t.title;
      const ex = map.get(key);
      if (ex) ex.tracks.push(t);
      else map.set(key, { album: key, artist: t.artist, cover: t, tracks: [t] });
    }
    return Array.from(map.values()).slice(0, 12);
  }, [pillTracks]);

  // 4. Artists
  const artistGroups = useMemo(() => {
    const map = new Map<string, ScannedTrack[]>();
    for (const t of pillTracks) {
      for (const artist of splitMultiValueTag(t.artist)) {
        const list = map.get(artist);
        if (list) list.push(t);
        else map.set(artist, [t]);
      }
    }
    return Array.from(map.entries())
      .map(([name, tracks]) => ({ name, tracks, cover: tracks[0] }))
      .sort((a, b) => b.tracks.length - a.tracks.length)
      .slice(0, 12);
  }, [pillTracks]);

  // 5. Quick Picks (4-row horizontally paged song columns)
  const quickPickColumns = useMemo(() => {
    const cols: ScannedTrack[][] = [];
    const pool = pillTracks.slice(0, 16);
    for (let i = 0; i < pool.length; i += 4) {
      cols.push(pool.slice(i, i + 4));
    }
    return cols;
  }, [pillTracks]);

  const handlePlay = useCallback(
    async (track: ScannedTrack, list: ScannedTrack[], idx: number) => {
      hapticTap();
      await playTrackFromList(track, list, idx);
      router.push('/player');
    },
    [playTrackFromList, router]
  );

  const handleShuffleAll = useCallback(async () => {
    if (pillTracks.length === 0) return;
    hapticMedium();
    const shuffled = [...pillTracks].sort(() => Math.random() - 0.5);
    await playTrackFromList(shuffled[0], shuffled, 0);
    router.push('/player');
  }, [pillTracks, playTrackFromList, router]);

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#000000';

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Ambient Artwork Wash */}
      <View pointerEvents="none" style={styles.chameleonWrap}>
        {chameleonUri ? (
          <Image
            source={{ uri: chameleonUri }}
            style={[StyleSheet.absoluteFill, { opacity: theme.isLight ? 0.2 : 0.32 }]}
            contentFit="cover"
            blurRadius={65}
            transition={500}
          />
        ) : (
          <LinearGradient
            colors={[`${theme.accent}30`, 'transparent']}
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

      <ScrollView
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        {/* TOP HEADER: Brand + Greeting (Left) & [Equalizer | Settings] Capsule (Right) */}
        <View style={styles.topHeader}>
          <View style={styles.brandLeft}>
            <LokdinLogoPlaceholder size={32} color={theme.text} />
            <View>
              <Text style={[styles.greetingText, { color: theme.textMuted }]}>
                {getGreeting()}
              </Text>
              <Text style={[styles.brandTitle, { color: theme.text, fontFamily: theme.fontFamily }]}>
                Lokdin
              </Text>
            </View>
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
            <View
              style={[
                styles.capsuleDivider,
                { backgroundColor: theme.border },
              ]}
            />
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

        {/* RELEVANT FILTER PILLS + 1-TAP SHUFFLE */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsRow}
        >
          <Pressable
            onPress={handleShuffleAll}
            style={[
              styles.shufflePill,
              { backgroundColor: `${theme.accent}22`, borderColor: `${theme.accent}66` },
            ]}
          >
            <Shuffle size={13} color={theme.accent} strokeWidth={2.5} />
            <Text style={[styles.shufflePillText, { color: theme.accent }]}>Shuffle</Text>
          </Pressable>

          {HOME_PILLS.map((pill) => {
            const active = activePill === pill.id;
            return (
              <Pressable
                key={pill.id}
                onPress={() => {
                  hapticSnap();
                  setActivePill(pill.id);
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
                  {pill.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* UPDATE BANNER (Only shown when a newer GitHub APK release exists) */}
        {updateInfo?.hasUpdate && (
          <Pressable
            onPress={() => {
              hapticMedium();
              openUpdateDownload(updateInfo.downloadUrl);
            }}
            style={[
              styles.updateBanner,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.accent },
            ]}
          >
            <Download size={18} color={theme.accent} strokeWidth={2.2} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.updateTitle, { color: theme.text }]}>
                Lokdin v{updateInfo.latestVersion} is available
              </Text>
              <Text style={[styles.updateSub, { color: theme.textMuted }]}>
                Installed v{updateInfo.currentVersion} • Tap to download APK
              </Text>
            </View>
            <ChevronRight size={18} color={theme.textMuted} />
          </Pressable>
        )}

        {/* COMPACT 2x2 JUMP BACK IN GRID */}
        {jumpBackTracks.length > 0 && (
          <View style={styles.quickGrid}>
            {jumpBackTracks.map((track, idx) => {
              const active = currentTrack?.id === track.id;
              return (
                <Pressable
                  key={`jb-${track.id}-${idx}`}
                  onPress={() => handlePlay(track, jumpBackTracks, idx)}
                  onLongPress={() => {
                    hapticMedium();
                    setMenuTrack(track);
                  }}
                  style={[
                    styles.quickTile,
                    {
                      backgroundColor: theme.surfaceAlt,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <TrackArtwork
                    uri={track.uri}
                    artworkUri={track.artworkUri}
                    size={54}
                    borderRadius={10}
                    theme={theme}
                  />
                  <View style={styles.quickTileMeta}>
                    <Text
                      style={[
                        styles.quickTileTitle,
                        { color: active ? theme.accent : theme.text },
                      ]}
                      numberOfLines={1}
                    >
                      {track.title}
                    </Text>
                    <Text
                      style={[styles.quickTileSub, { color: theme.textMuted }]}
                      numberOfLines={1}
                    >
                      {track.artist}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* 1. NEW SONGS / ACTIVE PILL SPOTLIGHT */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, fontFamily: theme.fontFamily },
            ]}
          >
            {spotlightHeading}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {spotlightTracks.map((track, idx) => (
              <Pressable
                key={`spot-${track.id}-${idx}`}
                onPress={() => handlePlay(track, spotlightTracks, idx)}
                onLongPress={() => {
                  hapticMedium();
                  setMenuTrack(track);
                }}
                style={[styles.portraitCard, { borderColor: theme.border }]}
              >
                <TrackArtwork
                  uri={track.uri}
                  artworkUri={track.artworkUri}
                  size={HERO_CARD_W}
                  borderRadius={22}
                  theme={theme}
                />
                <LinearGradient
                  pointerEvents="none"
                  colors={['transparent', 'rgba(8,10,12,0.48)', 'rgba(8,10,12,0.95)']}
                  locations={[0.38, 0.72, 1]}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.portraitBottomRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.portraitTitle} numberOfLines={1}>
                      {track.title}
                    </Text>
                    <Text style={styles.portraitSub} numberOfLines={1}>
                      {track.artist}
                    </Text>
                  </View>
                  <View style={styles.heroPlayBubble}>
                    <Play size={14} color="#000000" fill="#000000" style={{ marginLeft: 1.5 }} />
                  </View>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* 2. FAVORITES */}
        {activePill !== 'favorites' && (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderSpread}>
              <Text
                style={[
                  styles.sectionTitleInline,
                  { color: theme.text, fontFamily: theme.fontFamily },
                ]}
              >
                {hasLikedSongs ? 'Favorites' : 'Top Songs'}
              </Text>
              <Pressable
                onPress={() => {
                  hapticTap();
                  router.push('/playlists');
                }}
                style={styles.seeAllBtn}
              >
                <Text style={{ color: theme.textMuted, fontSize: 12.5, fontWeight: '600' }}>
                  See all
                </Text>
                <ChevronRight size={15} color={theme.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hScroll}
            >
              {favoriteTracks.map((track, idx) => (
                <Pressable
                  key={`fav-${track.id}-${idx}`}
                  onPress={() => handlePlay(track, favoriteTracks, idx)}
                  onLongPress={() => {
                    hapticMedium();
                    setMenuTrack(track);
                  }}
                  style={styles.squareCard}
                >
                  <View style={styles.squareArtWrap}>
                    <TrackArtwork
                      uri={track.uri}
                      artworkUri={track.artworkUri}
                      size={152}
                      borderRadius={16}
                      theme={theme}
                    />
                    <View style={styles.cornerPlayBadge}>
                      <Play size={12} color="#FFFFFF" fill="#FFFFFF" style={{ marginLeft: 1 }} />
                    </View>
                  </View>
                  <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                    {track.title}
                  </Text>
                  <Text style={[styles.cardSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {track.artist}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* 3. ALBUMS */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderSpread}>
            <Text
              style={[
                styles.sectionTitleInline,
                { color: theme.text, fontFamily: theme.fontFamily },
              ]}
            >
              Albums
            </Text>
            <Pressable
              onPress={() => {
                hapticTap();
                router.push('/library');
              }}
              style={styles.seeAllBtn}
            >
              <Text style={{ color: theme.textMuted, fontSize: 12.5, fontWeight: '600' }}>
                Library
              </Text>
              <ChevronRight size={15} color={theme.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {albumGroups.map((grp, idx) => (
              <Pressable
                key={`alb-${grp.album}-${idx}`}
                onPress={() => handlePlay(grp.tracks[0], grp.tracks, 0)}
                style={styles.squareCard}
              >
                <TrackArtwork
                  uri={grp.cover.uri}
                  artworkUri={grp.cover.artworkUri}
                  size={152}
                  borderRadius={16}
                  theme={theme}
                />
                <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                  {grp.album}
                </Text>
                <Text style={[styles.cardSub, { color: theme.textMuted }]} numberOfLines={1}>
                  {grp.artist}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* 4. ARTISTS */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, fontFamily: theme.fontFamily },
            ]}
          >
            Artists
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {artistGroups.map((art) => (
              <Pressable
                key={art.name}
                onPress={() => handlePlay(art.tracks[0], art.tracks, 0)}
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

        {/* 5. QUICK PICKS (4-Row Paged Song List) */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, fontFamily: theme.fontFamily },
            ]}
          >
            Quick Picks
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={MIX_COL_W + 14}
            decelerationRate="fast"
            contentContainerStyle={styles.hScroll}
          >
            {quickPickColumns.map((col, colIdx) => (
              <View key={`qp-${colIdx}`} style={[styles.mixCol, { width: MIX_COL_W }]}>
                {col.map((track, rowIdx) => {
                  const globalIdx = colIdx * 4 + rowIdx;
                  const active = currentTrack?.id === track.id;
                  return (
                    <Pressable
                      key={`${track.id}-${rowIdx}`}
                      onPress={() => handlePlay(track, pillTracks, globalIdx)}
                      onLongPress={() => {
                        hapticMedium();
                        setMenuTrack(track);
                      }}
                      style={styles.mixSongRow}
                    >
                      <TrackArtwork
                        uri={track.uri}
                        artworkUri={track.artworkUri}
                        size={52}
                        borderRadius={10}
                        theme={theme}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.mixSongTitle,
                            { color: active ? theme.accent : theme.text },
                          ]}
                          numberOfLines={1}
                        >
                          {track.title}
                        </Text>
                        <Text
                          style={[styles.mixSongArtist, { color: theme.textMuted }]}
                          numberOfLines={1}
                        >
                          {track.artist}
                        </Text>
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          hapticTap();
                          setMenuTrack(track);
                        }}
                        style={styles.rowMoreBtn}
                      >
                        <MoreVertical size={18} color={theme.textMuted} />
                      </Pressable>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>
      </ScrollView>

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
              ]
            : []
        }
        items={
          menuTrack
            ? [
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
                  label: 'Equalizer',
                  Icon: SlidersHorizontal,
                  dividerAbove: true,
                  onPress: () => router.push('/dsp'),
                },
                {
                  label: 'Song Info',
                  sublabel: `${menuTrack.artist} • ${menuTrack.album}`,
                  Icon: Info,
                  onPress: () => router.push('/lyrics'),
                },
              ]
            : []
        }
      />

      <OnboardingModal
        visible={showOnboarding}
        onComplete={() => setShowOnboarding(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  chameleonWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 290,
    overflow: 'hidden',
  },
  scrollBody: { paddingTop: 10, paddingBottom: 165, gap: 22 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  greetingText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  brandTitle: {
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.4,
    marginTop: -2,
  },
  headerCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 4,
    height: 40,
  },
  capsuleIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleDivider: {
    width: 1,
    height: 18,
  },
  pillsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  shufflePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  shufflePillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  filterPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 17,
    paddingVertical: 9,
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  updateBanner: {
    marginHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  updateTitle: { fontSize: 14, fontWeight: '700' },
  updateSub: { fontSize: 11.5, marginTop: 1 },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
    paddingHorizontal: 16,
  },
  quickTile: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 5,
    paddingRight: 10,
  },
  quickTileMeta: { flex: 1, gap: 1 },
  quickTileTitle: { fontSize: 12.5, fontWeight: '800' },
  quickTileSub: { fontSize: 11, fontWeight: '500' },
  sectionBlock: { gap: 12 },
  sectionHeaderSpread: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    paddingHorizontal: 16,
  },
  sectionTitleInline: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  hScroll: { paddingHorizontal: 16, gap: 14 },
  portraitCard: {
    width: HERO_CARD_W,
    height: Math.round(HERO_CARD_W * 1.15),
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#121214',
    borderWidth: 1,
    justifyContent: 'flex-end',
  },
  portraitBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 14,
  },
  portraitTitle: { color: '#FFFFFF', fontSize: 17.5, fontWeight: '800' },
  portraitSub: { color: 'rgba(255,255,255,0.72)', fontSize: 12.5, fontWeight: '500', marginTop: 1 },
  heroPlayBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareCard: { width: 152, gap: 6 },
  squareArtWrap: { width: 152, height: 152, position: 'relative' },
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
  cardTitle: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  cardSub: { fontSize: 12, fontWeight: '500', marginTop: -2 },
  artistCard: { width: 118, alignItems: 'center', gap: 6 },
  artistRing: {
    padding: 3,
    borderRadius: 62,
    borderWidth: 1,
  },
  artistName: { fontSize: 13.5, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  artistSub: { fontSize: 11.5, fontWeight: '500', marginTop: -3 },
  mixCol: { gap: 12 },
  mixSongRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mixSongTitle: { fontSize: 14.5, fontWeight: '700' },
  mixSongArtist: { fontSize: 12.5, marginTop: 2 },
  rowMoreBtn: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
});