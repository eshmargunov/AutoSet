import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Left-pointing chevron for "back" affordances — mirror of ChevronIcon
// (right-pointing, used for row disclosure), same thin-line react-native-svg
// approach.
export function ChevronLeftIcon({ size = 20, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M15 5l-7 7 7 7" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
