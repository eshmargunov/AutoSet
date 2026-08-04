import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// Plus glyph for "add" affordances (add-exercise dashed button, unselected
// row state on the add-exercise search screen) — matches CloseIcon/CheckIcon's
// thin-line react-native-svg approach, instead of the '+' text glyph.
export function PlusIcon({ size = 16, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}
