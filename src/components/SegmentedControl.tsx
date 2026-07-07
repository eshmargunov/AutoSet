import { Pressable, Text, View } from 'react-native';

type Option<T extends string> = {
  value: T;
  label: string;
};

type SegmentedControlProps<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
};

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  return (
    <View className="flex-row overflow-hidden rounded-lg border border-[#ddd]">
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            className={`flex-1 items-center py-2.5 ${selected ? 'bg-[#6200EE]' : 'bg-white'} ${
              index > 0 ? 'border-l border-[#ddd]' : ''
            }`}
          >
            <Text className={selected ? 'font-semibold text-white' : 'text-black'}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
