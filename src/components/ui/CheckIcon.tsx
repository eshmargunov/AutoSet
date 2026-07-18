import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Checkmark for "completed" affordances — matches CloseIcon/RotateIcon's
// thin-line react-native-svg approach, instead of the '✓' text glyph.
export function CheckIcon({ size = 14, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M5 13l4 4L19 7" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
