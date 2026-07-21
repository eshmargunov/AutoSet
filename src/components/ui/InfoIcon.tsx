import Svg, { Circle, Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// "i" in a circle — marks the fitness-level/goal hints on the onboarding
// form, matching CheckIcon/ChevronIcon's thin-line react-native-svg approach.
export function InfoIcon({ size = 15, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2} />
      <Path d="M12 11v5" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={12} cy={7.5} r={1.2} fill={color} />
    </Svg>
  );
}
