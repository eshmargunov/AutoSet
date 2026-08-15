import { TextInput, View } from 'react-native';
import type { KeyboardTypeOptions, TextInputProps } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Props = {
  label?: string;
  placeholder?: string;
  value?: string | number;
  onChangeText?: (text: string) => void;
  error?: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoCorrect?: boolean;
};

export function Input({
  label,
  placeholder = '',
  value,
  onChangeText,
  error,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
  autoCorrect = true,
}: Props) {
  return (
    <View style={{ marginBottom: spacing.lg }}>
      {label && (
        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xs }}>
          {label}
        </Text>
      )}
      <TextInput
        value={value !== undefined ? String(value) : ''}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        style={{
          borderRadius: radii.card,
          borderWidth: 1,
          borderColor: error ? colors.danger : colors.border,
          backgroundColor: colors.surfaceRaised,
          color: colors.textPrimary,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          fontSize: 16,
        }}
      />
      {error && (
        <Text variant="caption" color="danger" style={{ marginTop: spacing.xs }}>
          {error}
        </Text>
      )}
    </View>
  );
}
