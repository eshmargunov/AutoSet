import { and, eq, inArray, like, sql, type SQL } from 'drizzle-orm';

import { db } from '@/db/client';
import { exerciseMuscles, exercises, muscleGroups } from '@/db/schema';

import type { ExerciseCatalogRow } from './types';

export type ExerciseCatalogFilters = {
  // Raw DB muscle_groups.name values — already flattened from the selected
  // MuscleCluster keys by the caller (useExerciseCatalog), so this layer
  // stays UI-cluster-agnostic.
  muscleGroupNames: string[];
  equipment: string[];
  categories: string[];
  // Present only when the "Favorites" toggle is on — an explicit id list
  // rather than a userId, so this feature stays decoupled from wherever the
  // caller sources it (workout/hooks/useLikedExercises — "favorite" is the
  // same signal as exercisePreferences.preference === 'liked', not a
  // separate table).
  favoriteIds?: string[];
  // Present only while there's an active search query — precomputed by the
  // caller from the localized exercises.json name dictionary (see
  // useExerciseCatalog), since matching a translated name isn't a SQL-level
  // operation here.
  searchIds?: string[];
};

export type ExerciseCatalogPage = { rows: ExerciseCatalogRow[]; total: number };

// Niche categories hidden from the filter sheet by product decision
// (2026-07-26) — too few/unfamiliar exercises to be a useful filter facet
// for the general audience this app targets (see PRODUCT.md). Exercises in
// these categories still appear in the unfiltered catalog and in search;
// they just aren't selectable as a Category chip.
const HIDDEN_CATEGORIES = new Set(['strongman', 'powerlifting', 'olympic weightlifting']);

export async function getAllExerciseCategories(): Promise<string[]> {
  const rows = await db.selectDistinct({ category: exercises.category }).from(exercises);
  return rows.map((r) => r.category).filter((category) => !HIDDEN_CATEGORIES.has(category));
}

// SQL-level fallback for the search box: exercises.json (the translated
// name dictionary useExerciseCatalog scans first) is empty for English —
// the English UI displays exercises.name directly via defaultValue, with no
// separate translation needed — so an English search has nothing to scan
// client-side. Matching the raw DB name here covers English (and doubles as
// a safety net for any id missing from the Russian dictionary too). SQLite's
// LIKE is case-insensitive for ASCII by default, so no LOWER() needed.
export async function getExerciseIdsByNameMatch(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const rows = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(like(exercises.name, `%${trimmed}%`));
  return rows.map((r) => r.id);
}

// Shared condition-building for both the count-only preview (filter sheet's
// live "Показать N") and the paginated fetch below — `null` means the
// combination of filters can't match anything (e.g. an empty favorites/
// search id list), which callers short-circuit on rather than letting an
// `IN ()` reach SQLite.
async function resolveCatalogWhere(filters: ExerciseCatalogFilters): Promise<SQL | undefined | null> {
  if (filters.favoriteIds !== undefined && filters.favoriteIds.length === 0) return null;
  if (filters.searchIds !== undefined && filters.searchIds.length === 0) return null;

  let muscleFilterIds: string[] | undefined;
  if (filters.muscleGroupNames.length > 0) {
    const muscleRows = await db
      .selectDistinct({ exerciseId: exerciseMuscles.exerciseId })
      .from(exerciseMuscles)
      .innerJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
      .where(inArray(muscleGroups.name, filters.muscleGroupNames));
    muscleFilterIds = muscleRows.map((r) => r.exerciseId);
    if (muscleFilterIds.length === 0) return null;
  }

  const conditions = [
    filters.categories.length > 0 ? inArray(exercises.category, filters.categories) : undefined,
    filters.equipment.length > 0 ? inArray(exercises.equipment, filters.equipment) : undefined,
    muscleFilterIds ? inArray(exercises.id, muscleFilterIds) : undefined,
    filters.favoriteIds ? inArray(exercises.id, filters.favoriteIds) : undefined,
    filters.searchIds ? inArray(exercises.id, filters.searchIds) : undefined,
  ].filter((c): c is NonNullable<typeof c> => c !== undefined);

  return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function getExerciseCatalogCount(filters: ExerciseCatalogFilters): Promise<number> {
  const where = await resolveCatalogWhere(filters);
  if (where === null) return 0;
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(exercises)
    .where(where);
  return row?.count ?? 0;
}

export async function getExerciseCatalogPage(
  filters: ExerciseCatalogFilters,
  limit: number,
  offset: number,
): Promise<ExerciseCatalogPage> {
  const where = await resolveCatalogWhere(filters);
  if (where === null) return { rows: [], total: 0 };

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(exercises)
    .where(where);
  if (count === 0) return { rows: [], total: 0 };

  const pageRows = await db
    .select()
    .from(exercises)
    .where(where)
    .orderBy(exercises.name)
    .limit(limit)
    .offset(offset);
  if (pageRows.length === 0) return { rows: [], total: count };

  const pageIds = pageRows.map((r) => r.id);
  const muscleNameRows = await db
    .select({ exerciseId: exerciseMuscles.exerciseId, name: muscleGroups.name })
    .from(exerciseMuscles)
    .innerJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
    .where(and(inArray(exerciseMuscles.exerciseId, pageIds), eq(exerciseMuscles.role, 'primary')));

  const musclesByExercise = new Map<string, string[]>();
  for (const row of muscleNameRows) {
    const list = musclesByExercise.get(row.exerciseId) ?? [];
    list.push(row.name);
    musclesByExercise.set(row.exerciseId, list);
  }

  return {
    rows: pageRows.map((row) => ({
      id: row.id,
      name: row.name,
      equipment: row.equipment,
      category: row.category,
      primaryMuscles: musclesByExercise.get(row.id) ?? [],
    })),
    total: count,
  };
}
