import Svg, { Circle, Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// "Sliders" glyph for the Filters button on the exercise catalog — thin-line
// stroke, matching CloseIcon/HeartIcon's react-native-svg approach.
export function FilterIcon({ size = 16, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M3 6h12M17 6h4M3 12h6M11 12h10M3 18h14M19 18h2" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={15} cy={6} r={2} fill="none" stroke={color} strokeWidth={2} />
      <Circle cx={9} cy={12} r={2} fill="none" stroke={color} strokeWidth={2} />
      <Circle cx={17} cy={18} r={2} fill="none" stroke={color} strokeWidth={2} />
    </Svg>
  );
}
