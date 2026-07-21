import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Filled star for the "new PR" celebration moment — deliberately filled
// (unlike the thin-line CheckIcon/RotateIcon/ChevronIcon glyphs) since this
// one is meant to read as a small reward, not a neutral UI affordance.
export function StarIcon({ size = 20, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 2l2.4 5.4L20 8l-4 4 1 6-5-2.8L7 18l1-6-4-4 5.6-.6L12 2z" fill={color} />
    </Svg>
  );
}
