// src/components/FocusLyricsView.tsx
import { Share2, X } from 'lucide-react-native';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
    Modal,
    Pressable,
    ScrollView,
    Share,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { ScannedTrack } from '../audio/engineContract';
import type { LrcLine } from '../audio/libraryUtils';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { LokdinLogoPlaceholder } from './LokdinLogoPlaceholder';
import { SpringPressable } from './MotionPrimitives';
import { TrackArtwork } from './TrackArtwork';

interface FocusLyricsViewProps {
  lines: LrcLine[];
  activeIndex: number;
  lyricsGlow: boolean;
  track: ScannedTrack | null;
  onSeekTo: (timeMs: number) => void;
  onFindLyrics: () => void;
}

export const FocusLyricsView = memo(function FocusLyricsView({
  lines,
  activeIndex,
  lyricsGlow,
  track,
  onSeekTo,
  onFindLyrics,
}: FocusLyricsViewProps) {
  const { theme } = useLokdinApp();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lineYRef = useRef<Record<number, number>>({});
  const viewportHRef = useRef(360);
  const manualPauseUntilRef = useRef(0);

  const [quoteLine, setQuoteLine] = useState<string | null>(null);

  // Reset cached line positions when track changes
  useEffect(() => {
    lineYRef.current = {};
  }, [track?.id, lines.length]);

  // Auto-scroll active lyric line smoothly to focus center
  useEffect(() => {
    if (activeIndex < 0) return;
    if (Date.now() < manualPauseUntilRef.current) return;
    const y = lineYRef.current[activeIndex];
    if (typeof y === 'number') {
      const targetY = Math.max(0, y - viewportHRef.current * 0.34);
      scrollRef.current?.scrollTo({ y: targetY, animated: true });
    }
  }, [activeIndex]);

  const handleShareQuote = useCallback(async () => {
    if (!quoteLine) return;
    hapticMedium();
    const attribution = track ? `\n— ${track.title} · ${track.artist}` : '';
    try {
      await Share.share({
        message: `"${quoteLine}"${attribution}`,
      });
    } catch {
      // user dismissed share sheet
    }
  }, [quoteLine, track]);

  const activePillBg = theme.isLight ? theme.text : 'rgba(255,255,255,0.9)';
  const activePillText = theme.isLight ? theme.bg : '#090B0E';
  const accentBtnText = theme.isLight ? '#FFFFFF' : '#090B0E';

  if (lines.length === 0) {
    return (
      <Animated.View entering={FadeIn.duration(200)} style={styles.emptyWrap}>
        <Text style={[styles.emptyText, { color: theme.textMuted }]}>
          No offline lyrics saved for this track.
        </Text>
        <SpringPressable
          scaleTo={0.95}
          onPress={onFindLyrics}
          style={[styles.findBtn, { backgroundColor: activePillBg }]}
        >
          <Text style={{ color: activePillText, fontWeight: '800', fontSize: 13 }}>
            Find Synced Lyrics
          </Text>
        </SpringPressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      style={styles.root}
      onLayout={(e) => {
        viewportHRef.current = Math.max(180, e.nativeEvent.layout.height);
      }}
    >
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        onScrollBeginDrag={() => {
          manualPauseUntilRef.current = Date.now() + 4000;
        }}
        contentContainerStyle={styles.scrollContent}
      >
        {lines.map((line, idx) => {
          const active = idx === activeIndex;
          const past = activeIndex >= 0 && idx < activeIndex;
          const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : 0;
          const opacity = active ? 1 : past ? 0.34 : Math.max(0.42, 0.78 - dist * 0.1);

          return (
            <Pressable
              key={`${line.timeMs}-${idx}`}
              onLayout={(e) => {
                lineYRef.current[idx] = e.nativeEvent.layout.y;
              }}
              onPress={() => {
                hapticSnap();
                manualPauseUntilRef.current = 0;
                if (line.timeMs >= 0) onSeekTo(line.timeMs);
              }}
              onLongPress={() => {
                hapticMedium();
                setQuoteLine(line.text);
              }}
              style={({ pressed }) => [
                styles.lineHit,
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text
                style={[
                  styles.lyricLine,
                  {
                    color: active ? theme.text : theme.textMuted,
                    opacity,
                    fontFamily: theme.fontFamily,
                  },
                  active && styles.lyricLineActive,
                  active &&
                    lyricsGlow && {
                      textShadowColor: `${theme.accent}78`,
                      textShadowOffset: { width: 0, height: 0 },
                      textShadowRadius: 16,
                    },
                ]}
              >
                {line.text}
              </Text>
            </Pressable>
          );
        })}

        <Text style={[styles.tipText, { color: theme.textMuted }]}>
          Tap a line to seek · Long-press to create a lyric card
        </Text>
      </ScrollView>

      {/* SHAREABLE LIQUID GLASS LYRIC QUOTE CARD */}
      <Modal
        visible={Boolean(quoteLine)}
        transparent
        animationType="fade"
        onRequestClose={() => setQuoteLine(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setQuoteLine(null)}>
          <Pressable onPress={(e) => e.stopPropagation()} style={styles.cardWrap}>
            <LiquidGlassSurface radius={28} intensity={85} contentStyle={styles.quoteCard}>
              <View style={styles.quoteHeader}>
                <TrackArtwork
                  uri={track?.uri}
                  artworkUri={track?.artworkUri}
                  size={44}
                  borderRadius={10}
                  theme={theme}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.quoteTrack, { color: theme.text }]} numberOfLines={1}>
                    {track?.title ?? 'Lokdin'}
                  </Text>
                  <Text style={[styles.quoteArtist, { color: theme.textMuted }]} numberOfLines={1}>
                    {track?.artist ?? ''}
                  </Text>
                </View>
                <SpringPressable
                  scaleTo={0.9}
                  onPress={() => {
                    hapticTap();
                    setQuoteLine(null);
                  }}
                  style={[
                    styles.closeBtn,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <X size={15} color={theme.text} />
                </SpringPressable>
              </View>

              <Text
                style={[
                  styles.quoteBody,
                  { color: theme.text, fontFamily: theme.fontFamily },
                ]}
              >
                “{quoteLine}”
              </Text>

              <View style={styles.quoteFooter}>
                <View style={styles.brandRow}>
                  <LokdinLogoPlaceholder size={18} color={theme.textMuted} />
                  <Text style={[styles.brandText, { color: theme.textMuted }]}>Lokdin</Text>
                </View>

                <SpringPressable
                  scaleTo={0.95}
                  onPress={handleShareQuote}
                  style={[styles.shareBtn, { backgroundColor: theme.accent }]}
                >
                  <Share2 size={14} color={accentBtnText} strokeWidth={2.4} />
                  <Text style={{ color: accentBtnText, fontSize: 12.5, fontWeight: '800' }}>
                    Share Quote
                  </Text>
                </SpringPressable>
              </View>
            </LiquidGlassSurface>
          </Pressable>
        </Pressable>
      </Modal>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    gap: 20,
    paddingTop: 28,
    paddingBottom: 120,
  },
  lineHit: { paddingVertical: 2 },
  lyricLine: {
    fontSize: 23,
    fontWeight: '800',
    lineHeight: 31,
    letterSpacing: -0.35,
  },
  lyricLineActive: {
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.5,
  },
  tipText: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    opacity: 0.65,
    marginTop: 14,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  emptyText: { fontSize: 15, fontWeight: '500' },
  findBtn: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  cardWrap: { width: '100%' },
  quoteCard: { padding: 20, gap: 18 },
  quoteHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  quoteTrack: { fontSize: 14.5, fontWeight: '800' },
  quoteArtist: { fontSize: 12, fontWeight: '500', marginTop: 1 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quoteBody: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 30,
    letterSpacing: -0.3,
  },
  quoteFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brandText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
});