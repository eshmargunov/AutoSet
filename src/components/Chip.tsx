import { Pressable, Text, View } from 'react-native';

type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  badge?: boolean;
};

export function Chip({ label, selected, onPress, badge = false }: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      className={`flex-row items-center rounded-full border px-3.5 py-2 ${
        selected ? 'border-[#6200EE] bg-[#6200EE]' : 'border-[#ddd] bg-white'
      }`}
    >
      <Text className={selected ? 'font-semibold text-white' : 'text-black'}>{label}</Text>
      {badge && <View className="ml-1.5 h-1.5 w-1.5 rounded-full bg-[#6200EE]" />}
    </Pressable>
  );
}
