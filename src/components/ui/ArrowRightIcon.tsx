import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// A full arrow (shaft + head) — used where the direction reads as "this
// leads to that" (e.g. the cycle chips on the "Why this workout" sheet),
// as opposed to ChevronIcon's bare angle bracket, which this codebase
// reserves for row-disclosure ("go to detail") affordances.
export function ArrowRightIcon({ size = 15, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M5 12h14M13 6l6 6-6 6" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
