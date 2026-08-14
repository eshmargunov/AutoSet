import type BottomSheet from '@gorhom/bottom-sheet';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { BarbellIcon } from '@/components/ui/BarbellIcon';
import { CloseIcon } from '@/components/ui/CloseIcon';
import { FilterIcon } from '@/components/ui/FilterIcon';
import { HeartIcon } from '@/components/ui/HeartIcon';
import { Screen } from '@/components/ui/Screen';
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

  // isLast only turns true once the item is both the final loaded row *and*
  // there's nothing left to page in — otherwise a mid-pagination row would
  // wrongly get the bottom rounding while more rows are still to come below it.
  const isLastRow = (index: number) =>
    index === catalog.items.length - 1 && !catalog.isLoadingMore && catalog.items.length >= catalog.total;

  return (
    <Screen variant="tab" padded={false}>
      <View style={{ paddingHorizontal: spacing.screen }}>
        <AppBar title={t('catalog:tab_title')} titleVariant="pageTitle" />

        <SearchField
          value={catalog.query}
          onChangeText={catalog.setQuery}
          isFocused={isSearchFocused}
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setIsSearchFocused(false)}
          placeholder={t('catalog:search_placeholder')}
          onClear={() => catalog.setQuery('')}
          clearAccessibilityLabel={t('catalog:search_clear')}
        />

        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
          <ToggleChip
            icon={(color) => <HeartIcon size={13} color={color} filled={catalog.favoritesOnly} />}
            label={t('catalog:favorites')}
            active={catalog.favoritesOnly}
            onPress={catalog.toggleFavoritesOnly}
          />
          <ToggleChip
            icon={(color) => <FilterIcon size={13} color={color} />}
            label={t('catalog:filters')}
            active={catalog.activeFilterCount > 0}
            count={catalog.activeFilterCount}
            onPress={() => sheetRef.current?.expand()}
          />
        </View>

        {activeChips.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
            {activeChips.map((chip) => (
              <RemovableChip key={chip.key} label={chip.label} onPress={chip.onRemove} />
            ))}
          </View>
        )}

        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.lg, marginBottom: spacing.xs }}>
          {tCount(t, i18n.language, 'catalog:count', catalog.total)}
        </Text>
      </View>

      {catalog.isLoading && catalog.items.length === 0 ? (
        <View style={{ paddingHorizontal: spacing.screen, gap: spacing.sm }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={64} />
          ))}
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={catalog.items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: spacing.xxxl }}
          onEndReached={catalog.loadMore}
          onEndReachedThreshold={0.5}
          renderItem={({ item, index }) => (
            <ExerciseRow
              item={item}
              language={i18n.language}
              isFirst={index === 0}
              isLast={isLastRow(index)}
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
    </Screen>
  );
}

type SearchFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  isFocused: boolean;
  onFocus: () => void;
  onBlur: () => void;
  placeholder: string;
  onClear: () => void;
  clearAccessibilityLabel: string;
};

// One low-contrast interactive surface (HANDOFF.md §6 "Exercises") — the
// border only lifts a shade on focus/content, never to the primary accent.
function SearchField({ value, onChangeText, isFocused, onFocus, onBlur, placeholder, onClear, clearAccessibilityLabel }: SearchFieldProps) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        minHeight: 48,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: isFocused || value ? colors.border : colors.borderSubtle,
        borderRadius: radii.control,
        paddingHorizontal: spacing.md,
        marginTop: spacing.md,
      }}
    >
      <SearchIcon size={16} color={colors.textTertiary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        style={{ flex: 1, color: colors.textPrimary, fontSize: 15, padding: 0 }}
      />
      {value.length > 0 && (
        <Pressable onPress={onClear} hitSlop={8} accessibilityLabel={clearAccessibilityLabel}>
          <CloseIcon size={16} color={colors.textTertiary} />
        </Pressable>
      )}
    </View>
  );
}

type ToggleChipProps = {
  icon: (color: string) => React.ReactNode;
  label: string;
  active: boolean;
  count?: number;
  onPress: () => void;
};

// Favorites/Filters toolbar chips — a neutral raised surface + border for the
// active state, never a primary/blue fill (HANDOFF.md: "Selection uses
// checkbox / state, not blue background").
function ToggleChip({ icon, label, active, count, onPress }: ToggleChipProps) {
  const color = active ? colors.textPrimary : colors.textSecondary;
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 44,
        paddingHorizontal: spacing.md,
        borderRadius: radii.control,
        backgroundColor: active ? colors.surfaceInteractive : colors.surface,
        borderWidth: 1,
        borderColor: active ? colors.border : 'transparent',
      }}
    >
      {icon(color)}
      <Text variant="body" color={active ? 'textPrimary' : 'textSecondary'} style={{ fontWeight: active ? '600' : '400' }}>
        {label}
      </Text>
      {count !== undefined && count > 0 && (
        <View
          style={{
            minWidth: 16,
            height: 16,
            paddingHorizontal: 4,
            borderRadius: radii.pill,
            backgroundColor: colors.surfaceRaised,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="micro" color="textSecondary" style={{ fontWeight: '700' }}>
            {count}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

type RemovableChipProps = {
  label: string;
  onPress: () => void;
};

// Active-filter chip — same compact chip language as ToggleChip/FilterChip,
// wraps with the rest of the active-filter row (HANDOFF.md §6: "Active
// filters should wrap using the same FilterChip style").
function RemovableChip({ label, onPress }: RemovableChipProps) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityLabel={label}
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
        {label}
      </Text>
      <CloseIcon size={11} color={colors.textTertiary} />
    </Pressable>
  );
}

type ExerciseRowProps = {
  item: ExerciseCatalogItem;
  language: string;
  isFirst: boolean;
  isLast: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
};

// A long virtualized list can't be wrapped in one ListGroup surface (that
// component inserts dividers by iterating actual React children, which
// doesn't work against FlatList's virtualization) — so each row replicates
// ListGroup/ListRow's visual language itself: shared surface color, a top
// divider between rows, and card rounding bookending only the true first and
// last rows (see isLastRow above) so the whole list still reads as one
// continuous grouped surface (HANDOFF.md §6 "Exercises").
function ExerciseRow({ item, language, isFirst, isLast, onPress, onToggleFavorite }: ExerciseRowProps) {
  const { t } = useTranslation(['exercises', 'muscleGroups', 'catalog']);
  const [pressed, setPressed] = useState(false);
  const frames = getExerciseImages(item.id);
  const displayName = t(`exercises:${item.id}`, { defaultValue: item.name });
  const meta = item.primaryMuscles.map((name) => t(`muscleGroups:${name}`, { defaultValue: name })).join(', ');

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          minHeight: 62,
          paddingHorizontal: spacing.md + 2,
          paddingVertical: spacing.md,
          backgroundColor: colors.surface,
          borderTopLeftRadius: isFirst ? radii.card : 0,
          borderTopRightRadius: isFirst ? radii.card : 0,
          borderBottomLeftRadius: isLast ? radii.card : 0,
          borderBottomRightRadius: isLast ? radii.card : 0,
        },
        !isFirst && { borderTopWidth: 1, borderTopColor: colors.borderSubtle },
        pressed && { opacity: 0.6 },
      ]}
    >
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: radii.control - 2,
          backgroundColor: colors.surfaceRaised,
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
        <Text variant="bodyStrong" numberOfLines={1}>
          {displayName}
        </Text>
        {meta.length > 0 && (
          <Text variant="caption" color="textSecondary" numberOfLines={1} style={{ marginTop: 4 }}>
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
        <HeartIcon size={19} color={item.isFavorite ? colors.textPrimary : colors.textTertiary} filled={item.isFavorite} />
      </Pressable>
    </Pressable>
  );
}
