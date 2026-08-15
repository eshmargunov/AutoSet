import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { colors, radii, spacing, typography } from '@/theme/tokens';

import { CloseIcon } from './CloseIcon';
import { SearchIcon } from './SearchIcon';

type Props = {
  value: string;
  onChangeText: (value: string) => void;

  placeholder?: string;

  onFocus?: () => void;
  onBlur?: () => void;

  onClear?: () => void;
  clearAccessibilityLabel?: string;

  autoFocus?: boolean;
  disabled?: boolean;
};

const MIN_HEIGHT = 48;

// One low-contrast interactive surface (HANDOFF.md §6 "Exercises") — the
// border only lifts a shade on focus/content, never to the primary accent.
// Previously duplicated byte-for-byte between the exercise catalog and the
// add-exercise flow; both now render this (design-system hardening pass,
// see AutoSet_esign_System_Hardening_Handoff.md §4). Owns its own focus
// state rather than taking it as a prop — neither call site used it for
// anything beyond this border treatment.
export function SearchField({
  value,
  onChangeText,
  placeholder,
  onFocus,
  onBlur,
  onClear,
  clearAccessibilityLabel,
  autoFocus,
  disabled,
}: Props) {
  const [isFocused, setIsFocused] = useState(false);

  function handleFocus() {
    setIsFocused(true);
    onFocus?.();
  }

  function handleBlur() {
    setIsFocused(false);
    onBlur?.();
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        minHeight: MIN_HEIGHT,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: isFocused || value ? colors.border : colors.borderSubtle,
        borderRadius: radii.control,
        paddingHorizontal: spacing.md,
        marginTop: spacing.md,
      }}
    >
      <SearchIcon size={16} color={colors.textTertiary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={handleFocus}
        onBlur={handleBlur}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        editable={!disabled}
        style={[typography.body, { flex: 1, color: colors.textPrimary, padding: 0 }]}
      />
      {value.length > 0 && onClear && (
        <Pressable onPress={onClear} hitSlop={8} accessibilityLabel={clearAccessibilityLabel}>
          <CloseIcon size={16} color={colors.textTertiary} />
        </Pressable>
      )}
    </View>
  );
}
