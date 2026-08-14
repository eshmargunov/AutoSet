import { View } from 'react-native';

import { colors, radii } from '@/theme/tokens';

import { Text } from './Text';

export type SetState = 'completed' | 'active' | 'future';

type Props = {
  sets: { label: string; state: SetState }[];
};

const barColor: Record<SetState, string> = {
  completed: colors.success,
  active: colors.textPrimary,
  future: colors.surfaceInteractive,
};

const labelColor: Record<SetState, keyof typeof colors> = {
  completed: 'success',
  active: 'textPrimary',
  future: 'textTertiary',
};

// completed uses success green, active uses off-white, future uses neutral
// surface (HANDOFF.md §4) — never color alone: the label text below each bar
// also changes, so state doesn't rely on color perception alone.
export function SetProgress({ sets }: Props) {
  return (
    <View style={{ flexDirection: 'row', gap: 7 }}>
      {sets.map((set, index) => (
        <View key={index} style={{ flex: 1 }}>
          <View style={{ height: 6, borderRadius: radii.pill, backgroundColor: barColor[set.state] }} />
          <Text
            variant="micro"
            color={labelColor[set.state]}
            style={{ textAlign: 'center', marginTop: 6 }}
          >
            {set.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
