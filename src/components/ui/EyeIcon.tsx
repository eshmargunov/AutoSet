import Svg, { Circle, Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// "View plan" glyph for the home screen's quiet preview link (see
// app/(tabs)/index.tsx's TodayPlanCard) — thin-line, matching
// SearchIcon/HeartIcon's react-native-svg approach.
export function EyeIcon({ size = 14, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={2.6} stroke={color} strokeWidth={1.7} />
    </Svg>
  );
}
