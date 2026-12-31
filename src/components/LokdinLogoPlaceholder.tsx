// src/components/LokdinLogoPlaceholder.tsx
import { memo } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export const LokdinLogoPlaceholder = memo(function LokdinLogoPlaceholder({
  size = 28,
  color = '#FFFFFF',
}: {
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Rect
        x={2}
        y={2}
        width={28}
        height={28}
        rx={9}
        stroke={color}
        strokeWidth={2.2}
        fill="rgba(255,255,255,0.08)"
      />
      <Path
        d="M11 9.5 V22 H21"
        stroke={color}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Circle cx={21.5} cy={10.5} r={2.2} fill={color} />
    </Svg>
  );
});