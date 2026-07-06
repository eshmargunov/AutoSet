import { View, Text, FlatList } from 'react-native';
import { useRouter } from 'expo-router';

export default function WorkoutsScreen() {
  const router = useRouter();

  return (
    <View style={{ flex: 1, padding: 20 }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold' }}>Workouts</Text>
      
      <FlatList
        data={[]} // TODO: Загрузить из DB через api.ts
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <View style={{ 
            padding: 15, 
            borderBottomWidth: 1, 
            borderBottomColor: '#eee',
            backgroundColor: '#f5f5f5'
          }}
          >
            <Text>{item.name}</Text>
            <Text onPress={() => router.push(`/workout/${item.id}`)} style={{ color: 'blue', marginTop: 5 }}>
              Tap to view details →
            </Text>
          </View>
        )}
      />
    </View>
  );
}