import type { i18n as I18nInstance } from 'i18next';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getAllEquipmentTypes } from '@/features/profile/api';
import { useLikedExercises } from '@/features/workout/hooks/useLikedExercises';

import {
  getAllExerciseCategories,
  getExerciseCatalogCount,
  getExerciseCatalogPage,
  getExerciseIdsByNameMatch,
  type ExerciseCatalogFilters,
} from '../api';
import { MUSCLE_CLUSTER_MEMBERS, type MuscleCluster } from '../muscleClusters';
import type { ExerciseCatalogItem, ExerciseCatalogRow } from '../types';

const PAGE_SIZE = 30;

export type FilterSheetSelection = {
  muscleClusters: Set<MuscleCluster>;
  equipment: Set<string>;
  categories: Set<string>;
};

export type UseExerciseCatalog = {
  query: string;
  setQuery: (query: string) => void;
  favoritesOnly: boolean;
  toggleFavoritesOnly: () => void;
  muscleClusters: Set<MuscleCluster>;
  equipment: Set<string>;
  categories: Set<string>;
  activeFilterCount: number;
  applyFilters: (next: FilterSheetSelection) => void;
  equipmentOptions: string[];
  categoryOptions: string[];
  items: ExerciseCatalogItem[];
  total: number;
  isLoading: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
  toggleFavorite: (exerciseId: string) => void;
  // Used by the filter sheet to show a live "Показать N" count for a draft
  // selection, without touching the committed filters above until Apply.
  previewCount: (draft: FilterSheetSelection) => Promise<number>;
};

// Two-pronged search: the localized exercises.json dictionary (see
// src/i18n/locales/ru/exercises.json) covers Russian names, but the English
// counterpart is deliberately empty — English exercise names are the DB's
// own `exercises.name`, shown via i18next's `defaultValue` fallback rather
// than a translated string, so there's nothing to scan client-side for an
// English search. getExerciseIdsByNameMatch's SQL LIKE against the raw name
// covers English (and backstops any id missing from the Russian dictionary).
async function computeSearchIds(query: string, i18n: I18nInstance): Promise<string[] | undefined> {
  const trimmed = query.trim();
  if (!trimmed) return undefined;
  const q = trimmed.toLowerCase();
  const nameMap = (i18n.getResourceBundle(i18n.language, 'exercises') ?? {}) as Record<string, string>;
  const translatedIds = Object.entries(nameMap)
    .filter(([, name]) => name.toLowerCase().includes(q))
    .map(([id]) => id);
  const rawIds = await getExerciseIdsByNameMatch(trimmed);
  return Array.from(new Set([...translatedIds, ...rawIds]));
}

export function useExerciseCatalog(userId: number | undefined): UseExerciseCatalog {
  const { i18n } = useTranslation();
  // "Favorite" is deliberately the same signal as the exercise detail
  // screen's "Recommend more" (like) button, not a separate bookmark list —
  // see useLikedExercises.
  const favorites = useLikedExercises(userId);

  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [muscleClusters, setMuscleClusters] = useState<Set<MuscleCluster>>(new Set());
  const [equipment, setEquipment] = useState<Set<string>>(new Set());
  const [categories, setCategories] = useState<Set<string>>(new Set());

  const [equipmentOptions, setEquipmentOptions] = useState<string[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);

  useEffect(() => {
    getAllEquipmentTypes().then(setEquipmentOptions);
    getAllExerciseCategories().then(setCategoryOptions);
  }, []);

  const [rows, setRows] = useState<ExerciseCatalogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loadedPages, setLoadedPages] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const favoriteIdsFilter = favoritesOnly ? Array.from(favorites.likedIds) : undefined;

  const buildFilters = useCallback(
    (searchIds: string[] | undefined): ExerciseCatalogFilters => ({
      muscleGroupNames: Array.from(muscleClusters).flatMap((cluster) => MUSCLE_CLUSTER_MEMBERS[cluster]),
      equipment: Array.from(equipment),
      categories: Array.from(categories),
      favoriteIds: favoriteIdsFilter,
      searchIds,
    }),
    // favoriteIdsFilter is a fresh array each render; only its content
    // (favoritesOnly + the underlying Set reference) actually needs to
    // invalidate this callback, so those are what's listed instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [muscleClusters, equipment, categories, favoritesOnly, favorites.likedIds],
  );

  // A string fingerprint of the committed filters — used, rather than an
  // imperative `setIsLoading(true)` at the top of the effect below, to
  // *derive* isLoading (current fingerprint vs. the one the last resolved
  // fetch was for). Same "derived loading" pattern as useExerciseDetail.ts:
  // the effect body then only calls setState from inside the async work,
  // never synchronously, which is what react-hooks/set-state-in-effect flags.
  const filtersKey = useMemo(
    () =>
      JSON.stringify({
        m: Array.from(muscleClusters).sort(),
        e: Array.from(equipment).sort(),
        c: Array.from(categories).sort(),
        f: favoriteIdsFilter ? [...favoriteIdsFilter].sort() : null,
        q: query.trim().toLowerCase(),
        lang: i18n.language,
      }),
    [muscleClusters, equipment, categories, favoriteIdsFilter, query, i18n.language],
  );
  const [resolvedFiltersKey, setResolvedFiltersKey] = useState<string | null>(null);
  const isLoading = resolvedFiltersKey !== filtersKey;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const searchIds = await computeSearchIds(query, i18n);
      if (cancelled) return;
      const result = await getExerciseCatalogPage(buildFilters(searchIds), PAGE_SIZE, 0);
      if (cancelled) return;
      setRows(result.rows);
      setTotal(result.total);
      setLoadedPages(1);
      setResolvedFiltersKey(filtersKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [filtersKey, buildFilters, query, i18n]);

  async function loadMore() {
    if (isLoading || isLoadingMore || rows.length >= total) return;
    setIsLoadingMore(true);
    const searchIds = await computeSearchIds(query, i18n);
    const result = await getExerciseCatalogPage(buildFilters(searchIds), PAGE_SIZE, loadedPages * PAGE_SIZE);
    setRows((prev) => [...prev, ...result.rows]);
    setLoadedPages((p) => p + 1);
    setIsLoadingMore(false);
  }

  const previewCount = useCallback(
    async (draft: FilterSheetSelection) => {
      const searchIds = await computeSearchIds(query, i18n);
      return getExerciseCatalogCount({
        muscleGroupNames: Array.from(draft.muscleClusters).flatMap((cluster) => MUSCLE_CLUSTER_MEMBERS[cluster]),
        equipment: Array.from(draft.equipment),
        categories: Array.from(draft.categories),
        favoriteIds: favoriteIdsFilter,
        searchIds,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [favoritesOnly, favorites.likedIds, query, i18n],
  );

  const items: ExerciseCatalogItem[] = useMemo(
    () => rows.map((row) => ({ ...row, isFavorite: favorites.likedIds.has(row.id) })),
    [rows, favorites.likedIds],
  );

  return {
    query,
    setQuery,
    favoritesOnly,
    toggleFavoritesOnly: () => setFavoritesOnly((v) => !v),
    muscleClusters,
    equipment,
    categories,
    activeFilterCount: muscleClusters.size + equipment.size + categories.size,
    applyFilters: (next) => {
      setMuscleClusters(next.muscleClusters);
      setEquipment(next.equipment);
      setCategories(next.categories);
    },
    equipmentOptions,
    categoryOptions,
    items,
    total,
    isLoading,
    isLoadingMore,
    loadMore,
    toggleFavorite: favorites.toggle,
    previewCount,
  };
}
