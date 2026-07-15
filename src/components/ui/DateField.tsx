import DateTimePicker, { type DateTimePickerChangeEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, radii, spacing } from '@/theme/tokens';

import { Button } from './Button';
import { Text } from './Text';

type Props = {
  label?: string;
  placeholder?: string;
  value: Date | null;
  onChange: (date: Date) => void;
  error?: string;
  maximumDate?: Date;
  minimumDate?: Date;
  formatValue: (date: Date) => string;
};

export function DateField({
  label,
  placeholder = '',
  value,
  onChange,
  error,
  maximumDate,
  minimumDate,
  formatValue,
}: Props) {
  const { t } = useTranslation('common');
  const [isOpen, setIsOpen] = useState(false);

  function handleValueChange(_event: DateTimePickerChangeEvent, selectedDate: Date) {
    if (Platform.OS === 'android') setIsOpen(false);
    onChange(selectedDate);
  }

  function handleDismiss() {
    if (Platform.OS === 'android') setIsOpen(false);
  }

  return (
    <View style={{ marginBottom: spacing.lg }}>
      {label && (
        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xs }}>
          {label}
        </Text>
      )}
      <Pressable
        onPress={() => setIsOpen(true)}
        style={{
          borderRadius: radii.card,
          borderWidth: 1,
          borderColor: error ? colors.danger : colors.border,
          backgroundColor: colors.surfaceRaised,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
        }}
      >
        <Text style={{ fontSize: 16, color: value ? colors.textPrimary : colors.textTertiary }}>
          {value ? formatValue(value) : placeholder}
        </Text>
      </Pressable>
      {error && (
        <Text variant="caption" color="danger" style={{ marginTop: spacing.xs }}>
          {error}
        </Text>
      )}
      {isOpen && (
        <DateTimePicker
          value={value ?? maximumDate ?? new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onValueChange={handleValueChange}
          onDismiss={handleDismiss}
          maximumDate={maximumDate}
          minimumDate={minimumDate}
        />
      )}
      {isOpen && Platform.OS === 'ios' && (
        <View style={{ marginTop: spacing.sm }}>
          <Button label={t('done')} variant="secondary" onPress={() => setIsOpen(false)} />
        </View>
      )}
    </View>
  );
}
