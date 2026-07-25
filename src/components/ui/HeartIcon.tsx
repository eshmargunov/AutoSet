import Svg, { Path } from 'react-native-svg';

type Props = {
  size?: number;
  color: string;
  // Solid-fill state for the exercises-tab favorite toggle (a distinct
  // heart-shaped glyph from the "Like" preference button below, but shares
  // this component) — the "Like" button never passes this, so its
  // outline-only look is unchanged.
  filled?: boolean;
};

// "Like this exercise" / "favorite this exercise" glyph — thin-line heart
// matching TabIcons/RotateIcon's react-native-svg approach (no icon-font
// dependency).
export function HeartIcon({ size = 20, color, filled = false }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'}>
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
