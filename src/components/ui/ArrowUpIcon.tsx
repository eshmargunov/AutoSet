import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Vertical shaft + upward chevron — used where a footnote is about a value
// moving up/down (e.g. the "Why this weight" sheet's "feel adjusts weight ±"
// note), as opposed to ClockIcon's time/cycle framing.
export function ArrowUpIcon({ size = 13, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 3v18M5 10l7-7 7 7" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
