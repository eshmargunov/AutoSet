import { View, TextInput, Text } from 'react-native';
import type { KeyboardTypeOptions } from 'react-native';

interface InputProps {
  placeholder?: string;
  value?: string | number;
  onChangeText?: (text: string) => void;
  label?: string;
  error?: string;
  keyboardType?: KeyboardTypeOptions;
}

export function Input({
  placeholder = '',
  value,
  onChangeText,
  label,
  error,
  keyboardType = 'default',
}: InputProps) {
  return (
    <View className="mb-4">
      {label && <Text className="mb-1 text-sm font-semibold">{label}</Text>}
      <TextInput
        value={value !== undefined ? String(value) : ''}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#999"
        keyboardType={keyboardType}
        className={`rounded-lg border bg-white px-3.5 py-2.5 ${
          error ? 'border-[#B00020]' : 'border-[#ddd]'
        }`}
      />
      {error && <Text className="mt-1 text-xs text-[#B00020]">{error}</Text>}
    </View>
  );
}