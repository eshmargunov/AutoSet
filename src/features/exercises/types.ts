// One catalog row as read from the DB — deliberately excludes favorite
// state (that's cross-feature, composed in by useExerciseCatalog from
// features/favorites, see hooks/useExerciseCatalog.ts).
export type ExerciseCatalogRow = {
  id: string;
  name: string;
  equipment: string | null;
  category: string;
  primaryMuscles: string[];
};

export type ExerciseCatalogItem = ExerciseCatalogRow & { isFavorite: boolean };
