import { eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { users } from '@/db/schema';

import type { NewProfile, User } from './types';

export async function getUser(): Promise<User | null> {
  const rows = await db.select().from(users).limit(1);
  return rows[0] ?? null;
}

export async function createUser(input: NewProfile): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({ ...input, createdAt: new Date() })
    .returning();
  return user;
}

export async function updateUser(id: number, input: NewProfile): Promise<User> {
  const [user] = await db.update(users).set(input).where(eq(users.id, id)).returning();
  return user;
}
