import { View, TextInput, Text } from 'react-native';

interface InputProps {
  placeholder?: string;
  value?: string | number;
  onChangeText?: (text: string) => void;
  label?: string;
  error?: string;
}

export function Input({
  placeholder = '',
  value,
  onChangeText,
  label,
  error,
}: InputProps) {
  return (
    <View style={{ marginBottom: 16 }}>
      {label && (
        <Text style={{ fontSize: 14, fontWeight: '600', marginBottom: 4 }}>
          {label}
        </Text>
      )}
      <TextInput
        value={value ?? ''}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#999"
        style={{
          borderWidth: 1,
          borderColor: error ? '#B00020' : '#ddd',
          borderRadius: 8,
          paddingHorizontal: 14,
          paddingVertical: 10,
          backgroundColor: '#fff',
        }}
      />
      {error && <Text style={{ color: '#B00020', fontSize: 12, marginTop: 4 }}>{error}</Text>}
    </View>
  );
}