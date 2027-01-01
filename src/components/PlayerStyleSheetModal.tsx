// src/components/PlayerStyleSheetModal.tsx
import { RotateCcw, Sparkles, X } from 'lucide-react-native';
import { memo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useLokdinApp } from '../context/LokdinAppContext';
import {
  type ArtworkRadius,
  type ArtworkShadow,
  type ArtworkStyle,
  type BackdropStyle,
  type ScrubberStyle,
  usePlayerStyle,
  type VinylFinish,
  type VisualizerColorMode,
  type VisualizerMode,
} from '../theme/playerStyleStore';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { SpringPressable } from './MotionPrimitives';

interface PlayerStyleSheetModalProps {
  visible: boolean;
  onClose: () => void;
}

type StudioTab = 'stage' | 'visualizer' | 'atmosphere';

const ARTWORK_STYLES: { id: ArtworkStyle; label: string }[] = [
  { id: 'dissolve', label: 'Full-Bleed' },
  { id: 'framed', label: 'Framed' },
  { id: 'vinyl', label: 'Vinyl' },
  { id: 'cd', label: 'CD Disc' },
  { id: 'jewel', label: 'Jewel Case' },
  { id: 'cassette', label: 'Cassette' },
  { id: 'orb', label: 'Pulse Orb' },
];

const RADIUS_OPTS: { id: ArtworkRadius; label: string }[] = [
  { id: 'sharp', label: 'Sharp' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'soft', label: 'Soft' },
];

const SHADOW_OPTS: { id: ArtworkShadow; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'soft', label: 'Soft' },
  { id: 'aura', label: 'Glow Aura' },
];

const VINYL_FINISHES: { id: VinylFinish; label: string }[] = [
  { id: 'classic', label: 'Obsidian' },
  { id: 'smoke', label: 'Smoked' },
  { id: 'frosted', label: 'Frosted' },
  { id: 'holographic', label: 'Holographic' },
  { id: 'splatter', label: 'Splatter' },
  { id: 'gold', label: 'Gold' },
  { id: 'accent', label: 'Accent' },
];

const VIZ_MODES: { id: VisualizerMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'ribbon', label: 'Ribbon' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'starburst', label: 'Starburst' },
  { id: 'vu', label: 'Analog VU' },
  { id: 'bars', label: 'Bars' },
  { id: 'mirror', label: 'Mirror' },
  { id: 'wave', label: 'Wave' },
  { id: 'ring', label: 'Ring' },
  { id: 'dots', label: 'LED Dots' },
];

const VIZ_COLORS: { id: VisualizerColorMode; label: string }[] = [
  { id: 'accent', label: 'Theme Accent' },
  { id: 'mono', label: 'Monochrome' },
  { id: 'spectrum', label: 'Spectrum' },
];

const OVERLAY_OPACITIES = [
  { label: 'Subtle', value: 0.26 },
  { label: 'Balanced', value: 0.42 },
  { label: 'Vivid', value: 0.65 },
];

const SENSITIVITY_STEPS = [
  { label: 'Calm', value: 0.75 },
  { label: 'Balanced', value: 1.2 },
  { label: 'Punchy', value: 1.55 },
  { label: 'Max', value: 1.95 },
];

const BACKDROP_MODES: { id: BackdropStyle; label: string }[] = [
  { id: 'blur', label: 'Frosted Blur' },
  { id: 'vignette', label: 'Deep Vignette' },
  { id: 'aura', label: 'Color Aura' },
  { id: 'minimal', label: 'Minimal Solid' },
];

const SCRUBBER_MODES: { id: ScrubberStyle; label: string }[] = [
  { id: 'waveform', label: 'Waveform' },
  { id: 'bar', label: 'Thick Bar' },
  { id: 'minimal', label: 'Hairline' },
];

export const PlayerStyleSheetModal = memo(function PlayerStyleSheetModal({
  visible,
  onClose,
}: PlayerStyleSheetModalProps) {
  const { theme } = useLokdinApp();
  const { playerStyle, updatePlayerStyle, resetPlayerStyle } = usePlayerStyle();
  const [tab, setTab] = useState<StudioTab>('stage');

  const activePillBg = theme.isLight ? theme.text : '#FFFFFF';
  const activePillText = theme.isLight ? theme.bg : '#090B0E';

  const renderChip = <T extends string>(
    id: T,
    label: string,
    selected: boolean,
    onSelect: (val: T) => void
  ) => (
    <SpringPressable
      key={id}
      scaleTo={0.94}
      onPress={() => {
        hapticSnap();
        onSelect(id);
      }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? activePillBg : theme.surfaceAlt,
          borderColor: selected ? activePillBg : theme.border,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? activePillText : theme.text },
        ]}
      >
        {label}
      </Text>
    </SpringPressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassSurface radius={28} intensity={82} contentStyle={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Sparkles size={17} color={theme.accent} />
              <Text style={[styles.title, { color: theme.text }]}>Player Studio</Text>
            </View>
            <View style={styles.headerRight}>
              <SpringPressable
                scaleTo={0.9}
                onPress={() => {
                  hapticMedium();
                  resetPlayerStyle();
                }}
                style={[
                  styles.iconCircle,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <RotateCcw size={14} color={theme.textMuted} />
              </SpringPressable>
              <SpringPressable
                scaleTo={0.9}
                onPress={() => {
                  hapticTap();
                  onClose();
                }}
                style={[
                  styles.iconCircle,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <X size={15} color={theme.text} />
              </SpringPressable>
            </View>
          </View>

          <View
            style={[
              styles.tabBar,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            {(
              [
                { id: 'stage', label: 'Stage' },
                { id: 'visualizer', label: 'Visualizer' },
                { id: 'atmosphere', label: 'Atmosphere' },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    hapticSnap();
                    setTab(t.id);
                  }}
                  style={[
                    styles.tabBtn,
                    active && { backgroundColor: activePillBg },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? activePillText : theme.textMuted,
                      fontSize: 12,
                      fontWeight: active ? '800' : '600',
                    }}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            style={{ maxHeight: 350 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
          >
            {tab === 'stage' && (
              <>
                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  ARTWORK STYLE
                </Text>
                <View style={styles.chipWrap}>
                  {ARTWORK_STYLES.map((opt) =>
                    renderChip(
                      opt.id,
                      opt.label,
                      playerStyle.artworkStyle === opt.id,
                      (artworkStyle) => updatePlayerStyle({ artworkStyle })
                    )
                  )}
                </View>

                {playerStyle.artworkStyle === 'vinyl' && (
                  <>
                    <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                      VINYL PRESSING FINISH
                    </Text>
                    <View style={styles.chipWrap}>
                      {VINYL_FINISHES.map((opt) =>
                        renderChip(
                          opt.id,
                          opt.label,
                          playerStyle.vinylFinish === opt.id,
                          (vinylFinish) => updatePlayerStyle({ vinylFinish })
                        )
                      )}
                    </View>
                  </>
                )}

                {playerStyle.artworkStyle === 'framed' && (
                  <>
                    <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                      CORNER RADIUS
                    </Text>
                    <View style={styles.chipWrap}>
                      {RADIUS_OPTS.map((opt) =>
                        renderChip(
                          opt.id,
                          opt.label,
                          playerStyle.artworkRadius === opt.id,
                          (artworkRadius) => updatePlayerStyle({ artworkRadius })
                        )
                      )}
                    </View>

                    <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                      DEPTH & SHADOW
                    </Text>
                    <View style={styles.chipWrap}>
                      {SHADOW_OPTS.map((opt) =>
                        renderChip(
                          opt.id,
                          opt.label,
                          playerStyle.artworkShadow === opt.id,
                          (artworkShadow) => updatePlayerStyle({ artworkShadow })
                        )
                      )}
                    </View>

                    <View style={styles.switchRow}>
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <Text style={[styles.rowTitle, { color: theme.text }]}>
                          Floor Reflection
                        </Text>
                        <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                          Soft mirrored reflection beneath the artwork card
                        </Text>
                      </View>
                      <Switch
                        value={playerStyle.showReflection}
                        onValueChange={(showReflection) => {
                          hapticSnap();
                          updatePlayerStyle({ showReflection });
                        }}
                        trackColor={{ true: theme.accent, false: theme.knobTrack }}
                      />
                    </View>
                  </>
                )}

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      Bass-Reactive Pulse
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      Artwork breathes subtly in sync with low-end punch
                    </Text>
                  </View>
                  <Switch
                    value={playerStyle.bassPulse}
                    onValueChange={(bassPulse) => {
                      hapticSnap();
                      updatePlayerStyle({ bassPulse });
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>
              </>
            )}

            {tab === 'visualizer' && (
              <>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      Full-Screen Transparent Overlay
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      Floats the live visualizer across the entire player
                    </Text>
                  </View>
                  <Switch
                    value={playerStyle.visualizerFullscreen}
                    onValueChange={(visualizerFullscreen) => {
                      hapticSnap();
                      updatePlayerStyle({ visualizerFullscreen });
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>

                {playerStyle.visualizerFullscreen && (
                  <>
                    <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                      OVERLAY TRANSPARENCY
                    </Text>
                    <View style={styles.chipWrap}>
                      {OVERLAY_OPACITIES.map((opt) => {
                        const selected =
                          Math.abs(playerStyle.visualizerOpacity - opt.value) < 0.08;
                        return (
                          <SpringPressable
                            key={opt.label}
                            scaleTo={0.94}
                            onPress={() => {
                              hapticSnap();
                              updatePlayerStyle({ visualizerOpacity: opt.value });
                            }}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: selected ? activePillBg : theme.surfaceAlt,
                                borderColor: selected ? activePillBg : theme.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                { color: selected ? activePillText : theme.text },
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </SpringPressable>
                        );
                      })}
                    </View>
                  </>
                )}

                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  VISUALIZER MODE
                </Text>
                <View style={styles.chipWrap}>
                  {VIZ_MODES.map((opt) =>
                    renderChip(
                      opt.id,
                      opt.label,
                      playerStyle.visualizerMode === opt.id,
                      (visualizerMode) => updatePlayerStyle({ visualizerMode })
                    )
                  )}
                </View>

                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  COLOR PALETTE
                </Text>
                <View style={styles.chipWrap}>
                  {VIZ_COLORS.map((opt) =>
                    renderChip(
                      opt.id,
                      opt.label,
                      playerStyle.visualizerColorMode === opt.id,
                      (visualizerColorMode) => updatePlayerStyle({ visualizerColorMode })
                    )
                  )}
                </View>

                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  REACTIVITY / GAIN
                </Text>
                <View style={styles.chipWrap}>
                  {SENSITIVITY_STEPS.map((step) => {
                    const selected =
                      Math.abs(playerStyle.visualizerSensitivity - step.value) < 0.15;
                    return (
                      <SpringPressable
                        key={step.label}
                        scaleTo={0.94}
                        onPress={() => {
                          hapticSnap();
                          updatePlayerStyle({ visualizerSensitivity: step.value });
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: selected ? activePillBg : theme.surfaceAlt,
                            borderColor: selected ? activePillBg : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: selected ? activePillText : theme.text },
                          ]}
                        >
                          {step.label}
                        </Text>
                      </SpringPressable>
                    );
                  })}
                </View>
              </>
            )}

            {tab === 'atmosphere' && (
              <>
                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  BACKDROP STYLE
                </Text>
                <View style={styles.chipWrap}>
                  {BACKDROP_MODES.map((opt) =>
                    renderChip(
                      opt.id,
                      opt.label,
                      playerStyle.backdropStyle === opt.id,
                      (backdropStyle) => updatePlayerStyle({ backdropStyle })
                    )
                  )}
                </View>

                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  PROGRESS SCRUBBER
                </Text>
                <View style={styles.chipWrap}>
                  {SCRUBBER_MODES.map((opt) =>
                    renderChip(
                      opt.id,
                      opt.label,
                      playerStyle.scrubberStyle === opt.id,
                      (scrubberStyle) => updatePlayerStyle({ scrubberStyle })
                    )
                  )}
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      Adaptive Album Accent
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      Automatically shifts player highlights to match the track
                    </Text>
                  </View>
                  <Switch
                    value={playerStyle.adaptiveAccent}
                    onValueChange={(adaptiveAccent) => {
                      hapticSnap();
                      updatePlayerStyle({ adaptiveAccent });
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={[styles.rowTitle, { color: theme.text }]}>
                      Active Lyrics Glow
                    </Text>
                    <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                      Soft halo behind the currently sung lyric line
                    </Text>
                  </View>
                  <Switch
                    value={playerStyle.lyricsGlow}
                    onValueChange={(lyricsGlow) => {
                      hapticSnap();
                      updatePlayerStyle({ lyricsGlow });
                    }}
                    trackColor={{ true: theme.accent, false: theme.knobTrack }}
                  />
                </View>
              </>
            )}
          </ScrollView>
        </LiquidGlassSurface>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    paddingBottom: 16,
  },
  sheet: {
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 999,
    padding: 3,
    gap: 3,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: 12,
    paddingBottom: 4,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 2,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
});