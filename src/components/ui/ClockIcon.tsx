import Svg, { Circle, Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Circle + clock hands — used for time/cycle-relative footnotes (e.g. the
// "Why this workout" sheet's "start any group and the cycle shifts" note),
// distinct from InfoIcon's "i" glyph which reads as general info rather than
// something time/rotation-specific.
export function ClockIcon({ size = 13, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.8} />
      <Path d="M12 7.5v5l3 2" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
