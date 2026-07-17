import { openDatabaseSync } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';

import * as schema from './schema';

const expoDb = openDatabaseSync('gym-app.db', { enableChangeListener: true });

export const db = drizzle(expoDb, { schema });
