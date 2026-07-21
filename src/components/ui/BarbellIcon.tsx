import Svg, { Path, Rect } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Loaded-barbell glyph for the onboarding welcome screen's hero icon — filled
// shapes (plates + bar), matching RotateIcon's fill-based approach rather
// than the thin-line stroke glyphs used for neutral UI affordances.
export function BarbellIcon({ size = 28, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={1} y={9} width={3} height={6} rx={1} fill={color} />
      <Rect x={20} y={9} width={3} height={6} rx={1} fill={color} />
      <Rect x={5} y={7} width={2} height={10} rx={1} fill={color} />
      <Rect x={17} y={7} width={2} height={10} rx={1} fill={color} />
      <Path d="M7 12h10" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
    </Svg>
  );
}
