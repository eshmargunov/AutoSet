import { Pressable, Text } from 'react-native';

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  disabled?: boolean;
}

const textColors = {
  primary: 'text-white',
  secondary: 'text-white',
  danger: 'text-white',
  success: 'text-white',
};

const backgroundColors = {
  primary: 'bg-[#6200EE]',
  secondary: 'bg-[#757575]',
  danger: 'bg-[#B00020]',
  success: 'bg-[#2E7D32]',
};

export function Button({ title, onPress, variant = 'primary', disabled = false }: ButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={`items-center rounded-lg px-6 py-3.5 active:opacity-80 ${backgroundColors[variant]} ${disabled ? 'opacity-50' : ''}`}
    >
      <Text className={`font-semibold ${textColors[variant]}`}>{title}</Text>
    </Pressable>
  );
}