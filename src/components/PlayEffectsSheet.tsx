// src/components/PlayEffectsSheet.tsx
import BottomSheet, {
    BottomSheetBackdrop,
    type BottomSheetBackdropProps,
    BottomSheetScrollView,
} from '@gorhom/bottom-sheet';
import {
    Disc3,
    Flame,
    Gauge,
    Moon,
    Repeat,
    Repeat1,
    RotateCcw,
    Shuffle,
    Sparkles,
    Waves,
} from 'lucide-react-native';
import { forwardRef, memo, useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { audioEngine } from '../audio/engine';
import type { FadeCurveType } from '../audio/engineContract';
import { useLokdinApp } from '../context/LokdinAppContext';
import { hapticMedium, hapticSnap, hapticTap } from '../utils/haptics';

const SPEED_STEPS = [0.75, 0.85, 1.0, 1.15, 1.25, 1.5];
const CROSSFADE_STEPS = [0, 2, 4, 6, 8, 12];
const SLEEP_STEPS = [0, 15, 30, 45, 60];

export interface PlayEffectsSheetProps {
  shuffleOn: boolean;
  onToggleShuffle: () => void;
  repeatMode: 0 | 1 | 2;
  onSetRepeatMode: (mode: 0 | 1 | 2) => void;
  speed: number;
  pitchSemitones: number;
  vinylMode: boolean;
  onChangeSpeedPitch: (speed: number, pitchSemitones: number, vinylMode: boolean) => void;
  crossfadeSec: number;
  onChangeCrossfade: (sec: number, curve: FadeCurveType) => void;
  sleepRemainingSec: number | null;
  onSetSleepMinutes: (mins: number) => void;
  onToast: (msg: string) => void;
}

const PlayEffectsSheetBase = forwardRef<BottomSheet, PlayEffectsSheetProps>(
  function PlayEffectsSheetBase(
    {
      shuffleOn,
      onToggleShuffle,
      repeatMode,
      onSetRepeatMode,
      speed,
      pitchSemitones,
      vinylMode,
      onChangeSpeedPitch,
      crossfadeSec,
      onChangeCrossfade,
      sleepRemainingSec,
      onSetSleepMinutes,
      onToast,
    },
    ref
  ) {
    const { theme, activeDsp, updateActiveDsp } = useLokdinApp();
    const isDark = theme.id === 'obsidian' || theme.id === 'zen';
    const sheetBg = isDark ? '#14161B' : '#FFFFFF';
    const surfaceBg = isDark ? '#1D2028' : '#F3F0EB';
    const borderCol = isDark ? '#2A2E39' : '#E5DFD7';
    const textCol = isDark ? '#F5F7FA' : '#14171F';
    const mutedCol = isDark ? '#8B92A1' : '#78716A';
    const accent = isDark ? theme.accent : '#F22E46';

    const snapPoints = useMemo(() => ['72%'], []);

    const renderBackdrop = useCallback(
      (props: BottomSheetBackdropProps) => (
        <BottomSheetBackdrop
          {...props}
          appearsOnIndex={0}
          disappearsOnIndex={-1}
          opacity={0.55}
        />
      ),
      []
    );

    const applySlowedReverb = useCallback(() => {
      hapticMedium();
      onChangeSpeedPitch(0.84, 0, true);
      const rev = { enabled: true, roomSize: 0.78, damping: 0.35, wetMix: 0.36, width: 0.95 };
      updateActiveDsp({ reverb: rev });
      audioEngine.setReverb(rev);
      onToast('Slowed + Reverb active');
    }, [onChangeSpeedPitch, updateActiveDsp, onToast]);

    const applyNightcore = useCallback(() => {
      hapticMedium();
      onChangeSpeedPitch(1.22, 0, true);
      const rev = { ...activeDsp.reverb, enabled: false };
      updateActiveDsp({ reverb: rev });
      audioEngine.setReverb(rev);
      onToast('Nightcore active');
    }, [onChangeSpeedPitch, activeDsp.reverb, updateActiveDsp, onToast]);

    const resetEffects = useCallback(() => {
      hapticTap();
      onChangeSpeedPitch(1.0, 0, false);
      const rev = { ...activeDsp.reverb, enabled: false };
      updateActiveDsp({ reverb: rev });
      audioEngine.setReverb(rev);
      onToast('Playback effects reset');
    }, [onChangeSpeedPitch, activeDsp.reverb, updateActiveDsp, onToast]);

    return (
      <BottomSheet
        ref={ref}
        index={-1}
        snapPoints={snapPoints}
        enablePanDownToClose
        backdropComponent={renderBackdrop}
        backgroundStyle={{
          backgroundColor: sheetBg,
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          borderWidth: 1,
          borderColor: borderCol,
        }}
        handleIndicatorStyle={{ backgroundColor: mutedCol, width: 42, height: 4 }}
      >
        <BottomSheetScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Sheet Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View style={[styles.iconBadge, { backgroundColor: `${accent}20` }]}>
                <Sparkles size={18} color={accent} strokeWidth={2.2} />
              </View>
              <View>
                <Text style={[styles.title, { color: textCol }]}>Play Effects</Text>
                <Text style={[styles.subtitle, { color: mutedCol }]}>
                  Mode, tempo, crossfade & sleep timer
                </Text>
              </View>
            </View>

            <Pressable
              onPress={resetEffects}
              style={[styles.resetPill, { backgroundColor: surfaceBg, borderColor: borderCol }]}
            >
              <RotateCcw size={13} color={textCol} strokeWidth={2.2} />
              <Text style={[styles.resetText, { color: textCol }]}>Reset</Text>
            </Pressable>
          </View>

          {/* 1. Playback Mode: Shuffle & Repeat */}
          <View style={[styles.sectionCard, { backgroundColor: surfaceBg }]}>
            <Text style={[styles.sectionTitle, { color: mutedCol }]}>PLAYBACK ORDER</Text>
            <View style={styles.modeGrid}>
              <Pressable
                onPress={() => {
                  hapticSnap();
                  onToggleShuffle();
                }}
                style={[
                  styles.modeTile,
                  {
                    backgroundColor: shuffleOn ? accent : sheetBg,
                    borderColor: shuffleOn ? accent : borderCol,
                  },
                ]}
              >
                <Shuffle size={18} color={shuffleOn ? '#FFFFFF' : textCol} strokeWidth={2.2} />
                <Text
                  style={[
                    styles.modeLabel,
                    { color: shuffleOn ? '#FFFFFF' : textCol },
                  ]}
                >
                  {shuffleOn ? 'Shuffle On' : 'Shuffle'}
                </Text>
              </Pressable>

              {(
                [
                  { mode: 0, label: 'No Repeat', Icon: Repeat },
                  { mode: 1, label: 'Repeat 1', Icon: Repeat1 },
                  { mode: 2, label: 'Repeat All', Icon: Repeat },
                ] as const
              ).map(({ mode, label, Icon }) => {
                const active = repeatMode === mode;
                return (
                  <Pressable
                    key={mode}
                    onPress={() => {
                      hapticSnap();
                      onSetRepeatMode(mode);
                    }}
                    style={[
                      styles.modeTile,
                      {
                        backgroundColor: active ? accent : sheetBg,
                        borderColor: active ? accent : borderCol,
                      },
                    ]}
                  >
                    <Icon size={18} color={active ? '#FFFFFF' : textCol} strokeWidth={2.2} />
                    <Text
                      style={[
                        styles.modeLabel,
                        { color: active ? '#FFFFFF' : textCol },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 2. One-Tap Vibe Effects */}
          <View style={[styles.sectionCard, { backgroundColor: surfaceBg }]}>
            <Text style={[styles.sectionTitle, { color: mutedCol }]}>INSTANT VIBE FX</Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={applySlowedReverb}
                style={[styles.vibeBtn, { backgroundColor: '#163345' }]}
              >
                <Disc3 size={15} color="#F2B880" strokeWidth={2.2} />
                <Text style={styles.vibeBtnText}>Slowed + Reverb</Text>
              </Pressable>

              <Pressable
                onPress={applyNightcore}
                style={[styles.vibeBtn, { backgroundColor: '#3A192B' }]}
              >
                <Flame size={15} color="#FF7AA2" strokeWidth={2.2} />
                <Text style={styles.vibeBtnText}>Nightcore</Text>
              </Pressable>

              <Pressable
                onPress={resetEffects}
                style={[styles.vibeBtn, { backgroundColor: sheetBg, borderWidth: 1, borderColor: borderCol }]}
              >
                <Text style={[styles.vibeBtnText, { color: textCol }]}>Normal</Text>
              </Pressable>
            </View>
          </View>

          {/* 3. Speed & Pitch */}
          <View style={[styles.sectionCard, { backgroundColor: surfaceBg }]}>
            <View style={styles.rowBetween}>
              <View style={styles.labelWithIcon}>
                <Gauge size={14} color={mutedCol} strokeWidth={2.2} />
                <Text style={[styles.sectionTitle, { color: mutedCol }]}>
                  SPEED ({speed.toFixed(2)}x)
                </Text>
              </View>
              <View style={styles.vinylToggleRow}>
                <Text style={{ color: mutedCol, fontSize: 11, fontWeight: '700' }}>Vinyl Pitch</Text>
                <Switch
                  value={vinylMode}
                  onValueChange={(v) => {
                    hapticSnap();
                    onChangeSpeedPitch(speed, pitchSemitones, v);
                  }}
                  trackColor={{ true: accent, false: borderCol }}
                />
              </View>
            </View>

            <View style={styles.pillRow}>
              {SPEED_STEPS.map((s) => {
                const active = Math.abs(speed - s) < 0.01;
                return (
                  <Pressable
                    key={s}
                    onPress={() => {
                      hapticSnap();
                      onChangeSpeedPitch(s, pitchSemitones, vinylMode);
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? accent : sheetBg,
                        borderColor: active ? accent : borderCol,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? '#FFFFFF' : textCol }]}>
                      {s}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {!vinylMode && (
              <View style={styles.rowBetween}>
                <Text style={{ color: textCol, fontSize: 12, fontWeight: '700' }}>
                  Key Shift: {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} st
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => {
                      hapticSnap();
                      onChangeSpeedPitch(speed, Math.max(-12, pitchSemitones - 1), false);
                    }}
                    style={[styles.chip, { backgroundColor: sheetBg, borderColor: borderCol }]}
                  >
                    <Text style={[styles.chipText, { color: textCol }]}>−1</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticSnap();
                      onChangeSpeedPitch(speed, 0, false);
                    }}
                    style={[styles.chip, { backgroundColor: sheetBg, borderColor: borderCol }]}
                  >
                    <Text style={[styles.chipText, { color: mutedCol }]}>0</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticSnap();
                      onChangeSpeedPitch(speed, Math.min(12, pitchSemitones + 1), false);
                    }}
                    style={[styles.chip, { backgroundColor: sheetBg, borderColor: borderCol }]}
                  >
                    <Text style={[styles.chipText, { color: textCol }]}>+1</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {/* 4. Overlapping Song Crossfade */}
          <View style={[styles.sectionCard, { backgroundColor: surfaceBg }]}>
            <View style={styles.rowBetween}>
              <View style={styles.labelWithIcon}>
                <Waves size={14} color={mutedCol} strokeWidth={2.2} />
                <Text style={[styles.sectionTitle, { color: mutedCol }]}>SONG CROSSFADE</Text>
              </View>
              <Text style={{ color: accent, fontSize: 12, fontWeight: '800' }}>
                {crossfadeSec === 0 ? 'Gapless' : `${crossfadeSec}s Blend`}
              </Text>
            </View>

            <View style={styles.pillRow}>
              {CROSSFADE_STEPS.map((sec) => {
                const active = crossfadeSec === sec;
                return (
                  <Pressable
                    key={sec}
                    onPress={() => {
                      hapticSnap();
                      onChangeCrossfade(sec, 'equal_power');
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? accent : sheetBg,
                        borderColor: active ? accent : borderCol,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? '#FFFFFF' : textCol }]}>
                      {sec === 0 ? 'Off' : `${sec}s`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 5. Sleep Timer */}
          <View style={[styles.sectionCard, { backgroundColor: surfaceBg }]}>
            <View style={styles.rowBetween}>
              <View style={styles.labelWithIcon}>
                <Moon size={14} color={mutedCol} strokeWidth={2.2} />
                <Text style={[styles.sectionTitle, { color: mutedCol }]}>SLEEP TIMER</Text>
              </View>
              <Text style={{ color: sleepRemainingSec ? accent : mutedCol, fontSize: 12, fontWeight: '800' }}>
                {sleepRemainingSec
                  ? `${Math.floor(sleepRemainingSec / 60)}m ${sleepRemainingSec % 60}s left`
                  : 'Off'}
              </Text>
            </View>

            <View style={styles.pillRow}>
              {SLEEP_STEPS.map((mins) => {
                const active =
                  (mins === 0 && sleepRemainingSec === null) ||
                  (mins > 0 && sleepRemainingSec !== null && Math.ceil(sleepRemainingSec / 60) === mins);
                return (
                  <Pressable
                    key={mins}
                    onPress={() => {
                      hapticSnap();
                      onSetSleepMinutes(mins);
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? accent : sheetBg,
                        borderColor: active ? accent : borderCol,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? '#FFFFFF' : textCol }]}>
                      {mins === 0 ? 'Off' : `${mins}m`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </BottomSheetScrollView>
      </BottomSheet>
    );
  }
);

export const PlayEffectsSheet = memo(PlayEffectsSheetBase);

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingBottom: 34, gap: 12 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '900' },
  subtitle: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  resetText: { fontSize: 11, fontWeight: '800' },
  sectionCard: { borderRadius: 20, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  labelWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  vinylToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  modeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modeTile: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  modeLabel: { fontSize: 12, fontWeight: '800' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  vibeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  vibeBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  chipText: { fontSize: 12, fontWeight: '800' },
});