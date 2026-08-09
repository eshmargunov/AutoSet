import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BarbellIcon } from '@/components/ui/BarbellIcon';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { ChevronLeftIcon } from '@/components/ui/ChevronLeftIcon';
import { CloseIcon } from '@/components/ui/CloseIcon';
import { PlusIcon } from '@/components/ui/PlusIcon';
import { SearchIcon } from '@/components/ui/SearchIcon';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { getExerciseImages } from '@/db/seed/imageMap.generated';
import { useExerciseCatalog } from '@/features/exercises/hooks/useExerciseCatalog';
import type { ExerciseCatalogItem } from '@/features/exercises/types';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import { matchRotationKey } from '@/features/workout/rotation';
import { tCount, translateMuscleGroupNames } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

// A darker hairline than tokens.ts's colors.border, matching the header/footer
// dividers on the exercise detail screen's tab bar — used sparingly here for
// the two chrome edges (header bottom, footer top) that need to read as
// "structural" rather than a content-level border.
const HAIRLINE = '#181C1A';

export default function AddExerciseScreen() {
  const { t, i18n } = useTranslation(['workout', 'common', 'catalog', 'muscleGroups', 'exercises']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { session, addExercises } = useWorkoutSession(sessionId, user?.id);
  const catalog = useExerciseCatalog(user?.id);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [isCommitting, setIsCommitting] = useState(false);

  const existingIds = new Set(session?.exercises.map((e) => e.exerciseId) ?? []);
  const rotationKey = session ? matchRotationKey(session.muscleGroupNames) : null;
  const sessionName = session
    ? rotationKey
      ? t(`workout:rotationLabel.${rotationKey}`)
      : translateMuscleGroupNames(t, session.muscleGroupNames)
    : '';

  function toggle(exerciseId: string) {
    if (existingIds.has(exerciseId)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(exerciseId)) {
        next.delete(exerciseId);
      } else {
        next.add(exerciseId);
      }
      return next;
    });
  }

  async function handleCommit() {
    if (selected.size === 0 || isCommitting) return;
    setIsCommitting(true);
    try {
      await addExercises(Array.from(selected));
      router.back();
    } finally {
      setIsCommitting(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />

      <View
        style={{
          paddingTop: 64,
          paddingHorizontal: spacing.lg,
          paddingBottom: spacing.md,
          borderBottomWidth: 1,
          borderBottomColor: HAIRLINE,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityLabel={t('common:back')}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ChevronLeftIcon size={18} color={colors.textPrimary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text variant="title">{t('workout:addTitle')}</Text>
            {session && (
              <Text variant="caption" color="textTertiary" style={{ marginTop: 2 }}>
                {t('workout:addContext', { name: sessionName, count: session.exercises.length })}
              </Text>
            )}
          </View>
        </View>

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
            marginTop: spacing.md,
          }}
        >
          <SearchIcon size={17} color={colors.textTertiary} />
          <TextInput
            value={catalog.query}
            onChangeText={catalog.setQuery}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            placeholder={t('workout:addSearchPlaceholder')}
            placeholderTextColor={colors.textTertiary}
            style={{ flex: 1, color: colors.textPrimary, fontSize: 15, padding: 0 }}
          />
          {catalog.query.length > 0 && (
            <Pressable onPress={() => catalog.setQuery('')} hitSlop={8} accessibilityLabel={t('catalog:search_clear')}>
              <CloseIcon size={16} color={colors.textTertiary} />
            </Pressable>
          )}
        </View>
      </View>

      <Text
        variant="caption"
        color="textTertiary"
        style={{ paddingHorizontal: spacing.lg, marginTop: spacing.sm, marginBottom: spacing.xs }}
      >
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
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <ExerciseSelectRow
              item={item}
              isSelected={selected.has(item.id)}
              isAlreadyInSession={existingIds.has(item.id)}
              onToggle={() => toggle(item.id)}
              onView={() => router.push(`/workout/${sessionId}/exercise/${item.id}`)}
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
                {t('workout:addEmptyTitle')}
              </Text>
              <Text variant="caption" color="textTertiary" style={{ textAlign: 'center' }}>
                {t('workout:addEmptyHint')}
              </Text>
            </View>
          }
        />
      )}

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: HAIRLINE,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: spacing.xl,
        }}
      >
        <Pressable
          onPress={handleCommit}
          disabled={selected.size === 0 || isCommitting}
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radii.card,
            paddingVertical: 15,
            backgroundColor: selected.size > 0 ? colors.primary : colors.surface,
            opacity: isCommitting ? 0.7 : 1,
          }}
        >
          <Text
            variant="body"
            style={{ fontWeight: '600', color: selected.size > 0 ? colors.onPrimary : colors.textTertiary }}
          >
            {selected.size > 0
              ? tCount(t, i18n.language, 'workout:addCommit', selected.size)
              : t('workout:addExercise')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

type ExerciseSelectRowProps = {
  item: ExerciseCatalogItem;
  isSelected: boolean;
  isAlreadyInSession: boolean;
  onToggle: () => void;
  onView: () => void;
};

function ExerciseSelectRow({ item, isSelected, isAlreadyInSession, onToggle, onView }: ExerciseSelectRowProps) {
  const { t } = useTranslation(['exercises', 'muscleGroups', 'workout']);
  const frames = getExerciseImages(item.id);
  const displayName = t(`exercises:${item.id}`, { defaultValue: item.name });
  const meta = item.primaryMuscles.map((name) => t(`muscleGroups:${name}`, { defaultValue: name })).join(', ');

  return (
    <Pressable
      onPress={onView}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.sm,
        minHeight: 60,
        borderRadius: radii.card,
        backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.10)' : 'transparent',
        opacity: isAlreadyInSession ? 0.5 : 1,
      }}
    >
      <View
        style={{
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
          <BarbellIcon size={22} color={colors.textTertiary} />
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
        onPress={onToggle}
        disabled={isAlreadyInSession}
        hitSlop={10}
        accessibilityLabel={isSelected ? t('workout:addDeselectAccessibility') : t('workout:addSelectAccessibility')}
        style={{
          width: 30,
          height: 30,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isSelected ? colors.primary : 'transparent',
          borderWidth: isSelected ? 0 : 1,
          borderColor: colors.border,
        }}
      >
        {isSelected || isAlreadyInSession ? (
          <CheckIcon size={15} color={isSelected ? colors.onPrimary : colors.textTertiary} />
        ) : (
          <PlusIcon size={16} color={colors.textSecondary} />
        )}
      </Pressable>
    </Pressable>
  );
}
