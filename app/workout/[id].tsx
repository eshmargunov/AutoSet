import { View, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams();

  return (
    <View style={{ flex: 1, padding: 20 }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold' }}>Workout Details</Text>
      <Text>Workout ID: {id}</Text>
      {/* TODO: Загрузить детали тренировки из DB */}
    </View>
  );
}