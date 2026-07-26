// One catalog row as read from the DB — deliberately excludes favorite
// state (that's cross-feature, composed in by useExerciseCatalog from
// workout/hooks/useLikedExercises — "favorite" is the same signal as the
// exercise detail screen's "Recommend more" button, not a separate bookmark
// list, see hooks/useExerciseCatalog.ts).
export type ExerciseCatalogRow = {
  id: string;
  name: string;
  equipment: string | null;
  category: string;
  primaryMuscles: string[];
};

export type ExerciseCatalogItem = ExerciseCatalogRow & { isFavorite: boolean };
