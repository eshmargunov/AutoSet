import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Right-pointing chevron for row disclosure ("go to detail") affordances —
// matches CloseIcon/RotateIcon's thin-line react-native-svg approach, instead
// of relying on the '›' text glyph (inconsistent baseline/weight across fonts).
export function ChevronIcon({ size = 20, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M9 5l7 7-7 7" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
