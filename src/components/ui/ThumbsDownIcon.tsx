import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// "Don't suggest again" glyph — thin-line thumbs-down matching TabIcons/
// RotateIcon's react-native-svg approach (no icon-font dependency).
export function ThumbsDownIcon({ size = 20, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M17 3H7.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3H10v4a3 3 0 0 0 3 3l4-9V3zM21 14V3"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
