import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Small "x" glyph for dismiss/undo affordances — matches ThumbsDownIcon/
// HeartIcon/RotateIcon's thin-line react-native-svg approach.
export function CloseIcon({ size = 14, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M18 6 6 18M6 6l12 12" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
