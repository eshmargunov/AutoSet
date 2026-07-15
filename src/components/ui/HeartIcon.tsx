import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
};

// "Like this exercise" glyph — thin-line heart matching TabIcons/RotateIcon's
// react-native-svg approach (no icon-font dependency).
export function HeartIcon({ size = 20, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 20.5s-7.5-4.6-10-9.3C.5 8 2 4.5 5.6 4c2.2-.3 4.2.8 6.4 3 2.2-2.2 4.2-3.3 6.4-3 3.6.5 5.1 4 3.6 7.2-2.5 4.7-10 9.3-10 9.3z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
