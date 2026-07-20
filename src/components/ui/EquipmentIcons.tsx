import Svg, { Path } from 'react-native-svg';

type Props = {
  type: string;
  size?: number;
  color: string;
};

// One pictogram per equipment DB value, used by EquipmentPicker rows so the
// list scans by shape instead of by reading labels. Paths are the approved
// sketches from design_handoff_equipment/ — thin-line, matching the stroke
// convention of the other ui/*Icon components (CheckIcon, ChevronIcon, …).
const PATHS: Record<string, string> = {
  bands: 'M4 8c0 5 4 8 8 8s8-3 8-8M4 16c0-5 4-8 8-8s8 3 8 8',
  barbell: 'M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12',
  dumbbell: 'M4 8v8M7 6v12M17 6v12M20 8v8M7 12h10',
  kettlebells:
    'M9 6.5a3 3 0 0 1 6 0M8 9c-2 1.2-3.2 3.4-3.2 6A3 3 0 0 0 7.6 18h8.8a3 3 0 0 0 2.8-3c0-2.6-1.2-4.8-3.2-6',
  'e-z curl bar': 'M3 12h3M18 12h3M6 10l2 4 2-4 2 4 2-4 2 4 2-4',
  cable: 'M6 4h12M12 4v6M12 10a2 2 0 1 0 .01 0M10 18h4l-1-4h-2z',
  machine: 'M4 5v14M4 9h9v6H4M13 12h5v3M18 5v10',
  'body only': 'M12 4a2 2 0 1 0 .01 0M12 7v6M12 13l-4 5M12 13l4 5M6 10h12',
  'exercise ball': 'M12 3a9 9 0 1 0 .01 0M4 10c3 2 13 2 16 0M6 6c2 4 10 4 12 0M6 18c2-4 10-4 12 0',
  'medicine ball': 'M12 3a9 9 0 1 0 .01 0M12 3v18M3 12h18M6 6l12 12M18 6L6 18',
  'foam roll': 'M7 6h10a3 3 0 0 1 0 12H7a3 3 0 0 1 0-12M7 6a3 3 0 0 0 0 12M10 9v6M13 9v6',
  other: 'M6 12a1 1 0 1 0 .01 0M12 12a1 1 0 1 0 .01 0M18 12a1 1 0 1 0 .01 0',
};

export function EquipmentIcon({ type, size = 24, color }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[type] ?? PATHS.other} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
