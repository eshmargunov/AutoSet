import { View, Text } from 'react-native';

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
}

export function Button({ title, onPress, variant = 'primary' }: ButtonProps) {
  const colors = {
    primary: '#6200EE',
    secondary: '#757575',
    danger: '#B00020',
  };

  return (
    <View style={{ paddingVertical: 14, paddingHorizontal: 24, borderRadius: 8 }}>
      <Text style={{ color: colors[variant], fontWeight: '600' }}>{title}</Text>
    </View>
  );
}