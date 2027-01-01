// src/components/HardwareKnobRack.tsx
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface HardwareKnobRackProps {
  title?: string;
  subtitle?: string;
  isLight?: boolean;
  accent: string;
  textColor: string;
  mutedColor: string;
  children: React.ReactNode;
}

export const HardwareKnobRack = memo(function HardwareKnobRack({
  title,
  subtitle,
  isLight = false,
  accent,
  textColor,
  mutedColor,
  children,
}: HardwareKnobRackProps) {
  const screwBg = isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.20)';
  const screwSlot = isLight ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.72)';

  const renderScrew = () => (
    <View style={[styles.screw, { backgroundColor: screwBg }]}>
      <View style={[styles.screwSlot, { backgroundColor: screwSlot }]} />
    </View>
  );

  return (
    <LinearGradient
      colors={
        isLight
          ? ['#E8EDF5', '#DFE6F0', '#D7DFEC']
          : ['#161922', '#10131A', '#0B0D13']
      }
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={[
        styles.chassis,
        {
          borderColor: isLight
            ? 'rgba(15,23,42,0.14)'
            : 'rgba(255,255,255,0.12)',
        },
      ]}
    >
      {/* Top recessed rack header with corner screws */}
      <View style={styles.screwRow}>
        {renderScrew()}
        {title ? (
          <View style={styles.titleWrap}>
            <View style={[styles.statusLed, { backgroundColor: accent }]} />
            <Text style={[styles.title, { color: textColor }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
        ) : (
          <View />
        )}
        {renderScrew()}
      </View>

      {subtitle ? (
        <Text style={[styles.subtitle, { color: mutedColor }]}>{subtitle}</Text>
      ) : null}

      {/* Knob Row */}
      <View style={styles.knobRow}>{children}</View>

      {/* Bottom corner screws */}
      <View style={styles.bottomScrewRow}>
        {renderScrew()}
        <View
          style={[
            styles.ventLine,
            {
              backgroundColor: isLight
                ? 'rgba(15,23,42,0.10)'
                : 'rgba(255,255,255,0.08)',
            },
          ]}
        />
        {renderScrew()}
      </View>
    </LinearGradient>
  );
});

const styles = StyleSheet.create({
  chassis: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  screwRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomScrewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  screw: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screwSlot: {
    width: 6,
    height: 1.4,
    borderRadius: 1,
    transform: [{ rotate: '-35deg' }],
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusLed: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  title: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: -4,
  },
  knobRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-evenly',
    alignItems: 'flex-start',
    rowGap: 14,
    columnGap: 4,
    paddingVertical: 4,
  },
  ventLine: {
    flex: 1,
    height: 1.5,
    marginHorizontal: 14,
    borderRadius: 1,
  },
});