import type BottomSheet from '@gorhom/bottom-sheet';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BarbellIcon } from '@/components/ui/BarbellIcon';
import { CloseIcon } from '@/components/ui/CloseIcon';
import { FilterIcon } from '@/components/ui/FilterIcon';
import { HeartIcon } from '@/components/ui/HeartIcon';
import { SearchIcon } from '@/components/ui/SearchIcon';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { getExerciseImages } from '@/db/seed/imageMap.generated';
import { ExerciseFilterSheet } from '@/features/exercises/components/ExerciseFilterSheet';
import { useExerciseCatalog } from '@/features/exercises/hooks/useExerciseCatalog';
import type { ExerciseCatalogItem } from '@/features/exercises/types';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { tCount } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

// The exercise detail screen (app/workout/[id]/exercise/[exerciseId].tsx) is
// nested under an active workout session route and is reused here rather
// than duplicated (see design_handoff_exercises_tab/README.md). Session id 0
// never exists (autoIncrement starts at 1), so getWorkoutSession(0) resolves
// null and the screen falls back to its session-independent paths (no
// workoutExerciseId means the swap/dislike flow no-ops instead of crashing).
const NO_SESSION_ID = 0;

type ActiveFilterChip = {
  key: string;
  label: string;
  onRemove: () => void;
};

export default function ExercisesScreen() {
  const { t, i18n } = useTranslation(['catalog', 'muscleGroups', 'equipment', 'enums']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const catalog = useExerciseCatalog(user?.id);
  const sheetRef = useRef<BottomSheet>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const activeChips: ActiveFilterChip[] = [
    ...Array.from(catalog.muscleClusters).map((cluster) => ({
      key: `muscle:${cluster}`,
      label: t(`catalog:muscleClusters.${cluster}`),
      onRemove: () => {
        const next = new Set(catalog.muscleClusters);
        next.delete(cluster);
        catalog.applyFilters({ muscleClusters: next, equipment: catalog.equipment, categories: catalog.categories });
      },
    })),
    ...Array.from(catalog.equipment).map((value) => ({
      key: `equipment:${value}`,
      label: t(`equipment:${value}`, { defaultValue: value }),
      onRemove: () => {
        const next = new Set(catalog.equipment);
        next.delete(value);
        catalog.applyFilters({ muscleClusters: catalog.muscleClusters, equipment: next, categories: catalog.categories });
      },
    })),
    ...Array.from(catalog.categories).map((value) => ({
      key: `category:${value}`,
      label: t(`enums:category.${value}`, { defaultValue: value }),
      onRemove: () => {
        const next = new Set(catalog.categories);
        next.delete(value);
        catalog.applyFilters({ muscleClusters: catalog.muscleClusters, equipment: catalog.equipment, categories: next });
      },
    })),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />

      <View style={{ paddingTop: 64, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <Text variant="display" style={{ marginBottom: spacing.md }}>
          {t('catalog:tab_title')}
        </Text>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: isSearchFocused || catalog.query ? colors.primary : colors.border,
            borderRadius: radii.card,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            marginBottom: spacing.sm,
          }}
        >
          <SearchIcon size={16} color={colors.textTertiary} />
          <TextInput
            value={catalog.query}
            onChangeText={catalog.setQuery}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            placeholder={t('catalog:search_placeholder')}
            placeholderTextColor={colors.textTertiary}
            style={{ flex: 1, color: colors.textPrimary, fontSize: 15, padding: 0 }}
          />
          {catalog.query.length > 0 && (
            <Pressable onPress={() => catalog.setQuery('')} hitSlop={8} accessibilityLabel={t('catalog:search_clear')}>
              <CloseIcon size={16} color={colors.textTertiary} />
            </Pressable>
          )}
        </View>

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Pressable
            onPress={catalog.toggleFavoritesOnly}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              minHeight: 44,
              paddingHorizontal: spacing.md,
              borderRadius: radii.pill,
              backgroundColor: catalog.favoritesOnly ? colors.primaryMuted : colors.surface,
              borderWidth: 1,
              borderColor: catalog.favoritesOnly ? colors.primary : colors.border,
            }}
          >
            <HeartIcon
              size={14}
              color={catalog.favoritesOnly ? colors.primary : colors.textSecondary}
              filled={catalog.favoritesOnly}
            />
            <Text variant="body" color={catalog.favoritesOnly ? 'primary' : 'textSecondary'} style={{ fontWeight: '600' }}>
              {t('catalog:favorites')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => sheetRef.current?.expand()}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              minHeight: 44,
              paddingHorizontal: spacing.md,
              borderRadius: radii.pill,
              backgroundColor: catalog.activeFilterCount > 0 ? colors.primaryMuted : colors.surface,
              borderWidth: 1,
              borderColor: catalog.activeFilterCount > 0 ? colors.primary : colors.border,
            }}
          >
            <FilterIcon size={14} color={catalog.activeFilterCount > 0 ? colors.primary : colors.textSecondary} />
            <Text
              variant="body"
              color={catalog.activeFilterCount > 0 ? 'primary' : 'textSecondary'}
              style={{ fontWeight: '600' }}
            >
              {t('catalog:filters')}
            </Text>
            {catalog.activeFilterCount > 0 && (
              <View
                style={{
                  minWidth: 16,
                  height: 16,
                  paddingHorizontal: 4,
                  borderRadius: radii.pill,
                  backgroundColor: colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: '700', color: colors.onPrimary }}>
                  {catalog.activeFilterCount}
                </Text>
              </View>
            )}
          </Pressable>
        </View>

        {activeChips.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
            {activeChips.map((chip) => (
              <Pressable
                key={chip.key}
                onPress={chip.onRemove}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingLeft: spacing.sm,
                  paddingRight: spacing.xs,
                  paddingVertical: 5,
                  borderRadius: radii.pill,
                  backgroundColor: colors.surfaceRaised,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text variant="caption" color="textSecondary">
                  {chip.label}
                </Text>
                <CloseIcon size={11} color={colors.textTertiary} />
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <Text variant="caption" color="textTertiary" style={{ paddingHorizontal: spacing.lg, marginBottom: spacing.xs }}>
        {tCount(t, i18n.language, 'catalog:count', catalog.total)}
      </Text>

      {catalog.isLoading && catalog.items.length === 0 ? (
        <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={64} />
          ))}
        </View>
      ) : (
        <FlatList
          data={catalog.items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl }}
          onEndReached={catalog.loadMore}
          onEndReachedThreshold={0.5}
          renderItem={({ item }) => (
            <ExerciseRow
              item={item}
              language={i18n.language}
              onPress={() => router.push(`/workout/${NO_SESSION_ID}/exercise/${item.id}`)}
              onToggleFavorite={() => catalog.toggleFavorite(item.id)}
            />
          )}
          ListFooterComponent={
            catalog.isLoadingMore ? (
              <View style={{ paddingVertical: spacing.lg }}>
                <ActivityIndicator size="small" color={colors.textSecondary} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={{ paddingVertical: spacing.xxxl, alignItems: 'center' }}>
              <Text variant="body" color="textSecondary" style={{ marginBottom: spacing.xs }}>
                {t('catalog:empty_title')}
              </Text>
              <Text variant="caption" color="textTertiary" style={{ textAlign: 'center' }}>
                {catalog.query ? t('catalog:empty_hint_query') : t('catalog:empty_hint_default')}
              </Text>
            </View>
          }
        />
      )}

      <ExerciseFilterSheet
        ref={sheetRef}
        equipmentOptions={catalog.equipmentOptions}
        categoryOptions={catalog.categoryOptions}
        muscleClusters={catalog.muscleClusters}
        equipment={catalog.equipment}
        categories={catalog.categories}
        onApply={(next) => {
          catalog.applyFilters(next);
          sheetRef.current?.close();
        }}
        previewCount={catalog.previewCount}
      />
    </View>
  );
}

type ExerciseRowProps = {
  item: ExerciseCatalogItem;
  language: string;
  onPress: () => void;
  onToggleFavorite: () => void;
};

function ExerciseRow({ item, language, onPress, onToggleFavorite }: ExerciseRowProps) {
  const { t } = useTranslation(['exercises', 'muscleGroups', 'catalog']);
  const frames = getExerciseImages(item.id);
  const displayName = t(`exercises:${item.id}`, { defaultValue: item.name });
  const meta = item.primaryMuscles.map((name) => t(`muscleGroups:${name}`, { defaultValue: name })).join(', ');

  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.sm,
        minHeight: 60,
      }}
    >
      <View
        style={{
          flex: 0,
          width: 44,
          height: 44,
          borderRadius: 10,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {frames?.[0] ? (
          <Image source={frames[0]} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" />
        ) : (
          <BarbellIcon size={20} color={colors.textTertiary} />
        )}
      </View>

      <View style={{ flex: 1 }}>
        <Text variant="body" numberOfLines={1} style={{ fontWeight: '600' }}>
          {displayName}
        </Text>
        {meta.length > 0 && (
          <Text variant="caption" color="textTertiary" numberOfLines={1} style={{ marginTop: 2 }}>
            {meta}
          </Text>
        )}
      </View>

      <Pressable
        onPress={onToggleFavorite}
        hitSlop={10}
        accessibilityLabel={
          item.isFavorite ? t('catalog:favoriteRemoveAccessibility') : t('catalog:favoriteAddAccessibility')
        }
        style={{ padding: spacing.xs }}
      >
        <HeartIcon size={19} color={item.isFavorite ? colors.primary : colors.textTertiary} filled={item.isFavorite} />
      </Pressable>
    </Pressable>
  );
}
