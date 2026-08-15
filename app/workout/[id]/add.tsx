import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { BarbellIcon } from '@/components/ui/BarbellIcon';
import { BottomAction } from '@/components/ui/BottomAction';
import { Button } from '@/components/ui/Button';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow, toGroupedPosition } from '@/components/ui/ListGroup';
import { Screen } from '@/components/ui/Screen';
import { SearchField } from '@/components/ui/SearchField';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { getExerciseImages } from '@/db/seed/imageMap.generated';
import { useExerciseCatalog } from '@/features/exercises/hooks/useExerciseCatalog';
import type { ExerciseCatalogItem } from '@/features/exercises/types';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import { matchRotationKey } from '@/features/workout/rotation';
import { tCount, translateMuscleGroupNames } from '@/i18n';
import { colors, opacity, radii, spacing } from '@/theme/tokens';

export default function AddExerciseScreen() {
  const { t, i18n } = useTranslation(['workout', 'common', 'catalog', 'muscleGroups', 'exercises']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { session, addExercises } = useWorkoutSession(sessionId, user?.id);
  const catalog = useExerciseCatalog(user?.id);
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

  // isLast only turns true once the item is both the final loaded row *and*
  // there's nothing left to page in — otherwise a mid-pagination row would
  // wrongly get the bottom rounding while more rows are still to come below it.
  const isLastRow = (index: number) =>
    index === catalog.items.length - 1 && !catalog.isLoadingMore && catalog.items.length >= catalog.total;

  return (
    <Screen variant="workout" padded={false}>
      <View style={{ paddingHorizontal: spacing.screen }}>
        <AppBar
          back
          title={t('workout:addTitle')}
          subtitle={session ? t('workout:addContext', { name: sessionName, count: session.exercises.length }) : undefined}
        />

        <SearchField
          value={catalog.query}
          onChangeText={catalog.setQuery}
          placeholder={t('workout:addSearchPlaceholder')}
          onClear={() => catalog.setQuery('')}
          clearAccessibilityLabel={t('catalog:search_clear')}
        />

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
          contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingBottom: spacing.xxxl + 88 }}
          onEndReached={catalog.loadMore}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item, index }) => (
            <ExerciseSelectRow
              item={item}
              isSelected={selected.has(item.id)}
              isAlreadyInSession={existingIds.has(item.id)}
              isFirst={index === 0}
              isLast={isLastRow(index)}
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
          ListEmptyComponent={<EmptyState title={t('workout:addEmptyTitle')} description={t('workout:addEmptyHint')} />}
        />
      )}

      <BottomAction>
        <Button
          label={selected.size > 0 ? tCount(t, i18n.language, 'workout:addCommit', selected.size) : t('workout:addExercise')}
          onPress={handleCommit}
          disabled={selected.size === 0 || isCommitting}
        />
      </BottomAction>
    </Screen>
  );
}

type ExerciseSelectRowProps = {
  item: ExerciseCatalogItem;
  isSelected: boolean;
  isAlreadyInSession: boolean;
  isFirst: boolean;
  isLast: boolean;
  onToggle: () => void;
  onView: () => void;
};

// This checkbox's own proportions, not a shape reused elsewhere.
const CHECKBOX_RADIUS = 6;

// Same virtualized-list row family as the catalog's ExerciseRow (see that
// file's comment) — shared surface/divider/rounding language, but with a
// checkbox-style trailing indicator instead of a favorite heart. The
// checkbox uses colors.textPrimary for the checked state, matching the
// in-progress workout screen's ExerciseRow checkbox — never a blue/primary
// fill (HANDOFF.md: "Selection uses checkbox / state, not blue background").
// Wraps ListRow rather than passing it `onPress` directly — the "already in
// session" dimmed treatment applies flat opacity with *no* extra press-state
// darkening on top (a plain multiply would double-dim it), which needs to
// live above ListRow's own press handling, not inside it.
function ExerciseSelectRow({ item, isSelected, isAlreadyInSession, isFirst, isLast, onToggle, onView }: ExerciseSelectRowProps) {
  const { t } = useTranslation(['exercises', 'muscleGroups', 'workout']);
  const [pressed, setPressed] = useState(false);
  const frames = getExerciseImages(item.id);
  const displayName = t(`exercises:${item.id}`, { defaultValue: item.name });
  const meta = item.primaryMuscles.map((name) => t(`muscleGroups:${name}`, { defaultValue: name })).join(', ');
  const checked = isSelected || isAlreadyInSession;

  return (
    <Pressable
      onPress={onView}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        { opacity: isAlreadyInSession ? 0.5 : 1 },
        pressed && !isAlreadyInSession && { opacity: opacity.pressed },
      ]}
    >
      <ListRow
        groupedPosition={toGroupedPosition(isFirst, isLast)}
        leading={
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
        }
        title={displayName}
        subtitle={isAlreadyInSession ? t('workout:addAlreadyInSession') : meta}
        trailing={
          <Pressable
            onPress={onToggle}
            disabled={isAlreadyInSession}
            hitSlop={12}
            accessibilityRole="checkbox"
            accessibilityState={{ checked, disabled: isAlreadyInSession }}
            accessibilityLabel={isSelected ? t('workout:addDeselectAccessibility') : t('workout:addSelectAccessibility')}
            style={{
              width: 22,
              height: 22,
              borderRadius: CHECKBOX_RADIUS,
              borderWidth: 1,
              borderColor: checked ? colors.textPrimary : colors.border,
              backgroundColor: checked ? colors.textPrimary : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {checked && <CheckIcon size={13} color={colors.background} />}
          </Pressable>
        }
      />
    </Pressable>
  );
}
