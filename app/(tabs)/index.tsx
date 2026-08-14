import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { EyeIcon } from '@/components/ui/EyeIcon';
import { Pill } from '@/components/ui/Pill';
import { Text } from '@/components/ui/Text';
import type { DeloadStatus } from '@/features/workout/deload';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useDeloadStatus } from '@/features/workout/hooks/useDeloadStatus';
import { useHomeWorkout, type NextRotationPreview } from '@/features/workout/hooks/useHomeWorkout';
import { orderMuscleNamesByStatus } from '@/features/workout/muscleHeatmap';
import type { MuscleHeatmapEntry } from '@/features/workout/muscleHeatmap';
import { matchRotationKey, MUSCLE_GROUP_ROTATION } from '@/features/workout/rotation';
import type { CompletedSessionSummary } from '@/features/workout/types';
import { translateMuscleGroupNames } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

type TFunc = ReturnType<typeof useTranslation>['t'];

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

// useHomeWorkout's isRefreshing flips true for every refresh (navigation
// focus and the app returning to the foreground both trigger one silently,
// with no navigation transition to justify a loading state on their own —
// see useHomeWorkout.ts). Most of those resolve near-instantly against the
// local DB, so surfacing every one would just flicker; this only shows the
// indicator once a refresh has been running continuously for
// REFRESH_INDICATOR_DELAY_MS.
const REFRESH_INDICATOR_DELAY_MS = 1000;

function useDelayedFlag(value: boolean, delayMs: number): boolean {
  const [delayed, setDelayed] = useState(false);
  // Resetting to false the instant `value` goes false is adjusted during
  // render (React's recommended pattern for "derived state that needs to
  // reset on a prop change") rather than in the effect below, since
  // react-hooks/set-state-in-effect flags a setState called synchronously
  // in an effect body. The effect itself only ever calls setDelayed from
  // inside the setTimeout callback, which the rule doesn't flag.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (!value) setDelayed(false);
  }

  useEffect(() => {
    if (!value) return;
    const timeout = setTimeout(() => setDelayed(true), delayMs);
    return () => clearTimeout(timeout);
  }, [value, delayMs]);

  return delayed;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Monday-start week (ISO 8601), local time — matches the annotation's
// "current ISO week" framing for the weekly-frequency streak.
function getWeekStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diffToMonday);
  return start;
}

type HistoryWeekGroup = {
  key: string;
  weekStart: Date;
  data: CompletedSessionSummary[];
};

// history arrives sorted newest-first (see getCompletedSessions' ORDER BY),
// so grouping by first-appearance order keeps weeks in that same order
// without a separate sort pass.
function groupHistoryByWeek(history: CompletedSessionSummary[]): HistoryWeekGroup[] {
  const groups: HistoryWeekGroup[] = [];
  const indexByKey = new Map<string, number>();

  for (const session of history) {
    const weekStart = getWeekStart(session.startedAt);
    const key = weekStart.toISOString();
    let index = indexByKey.get(key);
    if (index === undefined) {
      index = groups.length;
      indexByKey.set(key, index);
      groups.push({ key, weekStart, data: [] });
    }
    groups[index].data.push(session);
  }

  return groups;
}

function formatWeekRangeLabel(weekStart: Date, language: string, t: TFunc): string {
  const currentWeekStart = getWeekStart(new Date());
  if (isSameDay(weekStart, currentWeekStart)) return t('home:historyWeek.current');

  const previousWeekStart = new Date(currentWeekStart);
  previousWeekStart.setDate(previousWeekStart.getDate() - 7);
  if (isSameDay(weekStart, previousWeekStart)) return t('home:historyWeek.previous');

  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
  const startLabel = weekStart.toLocaleDateString(language, { day: 'numeric', month: 'short' });
  const endLabel = weekEnd.toLocaleDateString(language, { day: 'numeric', month: 'short' });
  return `${startLabel} – ${endLabel}`;
}

export default function WorkoutsScreen() {
  const { t, i18n } = useTranslation(['home', 'workout', 'muscleGroups']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { inProgressSessionId, history, nextRotation, isStarting, isRefreshing, start } = useHomeWorkout(user?.id);
  const showRefreshingIndicator = useDelayedFlag(isRefreshing, REFRESH_INDICATOR_DELAY_MS);
  const deload = useDeloadStatus(user?.id);

  const weekGroups = useMemo(() => groupHistoryByWeek(history), [history]);
  // Only the most-recent week (whichever one is first, per the desc-sorted
  // grouping above) is expanded by default — every other week starts
  // collapsed so the list doesn't grow unbounded as history accumulates.
  // Explicit user toggles are tracked as overrides on top of that default,
  // so they survive refetches (e.g. focus refresh) rather than resetting.
  const mostRecentWeekKey = weekGroups[0]?.key;
  const [expandedOverrides, setExpandedOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());

  function isWeekExpanded(key: string): boolean {
    return expandedOverrides.get(key) ?? key === mostRecentWeekKey;
  }

  function toggleWeek(key: string) {
    setExpandedOverrides((prev) => {
      const next = new Map(prev);
      next.set(key, !isWeekExpanded(key));
      return next;
    });
  }

  async function handlePress() {
    if (inProgressSessionId) {
      router.push(`/workout/${inProgressSessionId}`);
      return;
    }
    const sessionId = await start();
    router.push(`/workout/${sessionId}`);
  }

  const sections = weekGroups.map((group) => ({
    key: group.key,
    weekStart: group.weekStart,
    count: group.data.length,
    data: isWeekExpanded(group.key) ? group.data : [],
  }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}
        stickySectionHeadersEnabled={false}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        ListHeaderComponent={
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg }}>
              <Text variant="display">{t('home:title')}</Text>
              {showRefreshingIndicator && (
                <ActivityIndicator
                  size="small"
                  color={colors.textSecondary}
                  accessibilityLabel={t('home:refreshing')}
                />
              )}
            </View>

            {inProgressSessionId ? (
              <Button
                label={isStarting ? t('home:starting') : t('home:resumeWorkout')}
                onPress={handlePress}
                disabled={isStarting}
              />
            ) : nextRotation ? (
              <TodayPlanCard
                nextRotation={nextRotation}
                isStarting={isStarting}
                onPress={handlePress}
                onViewPlan={() => router.push('/workout/preview')}
                t={t}
              />
            ) : (
              <Button
                label={isStarting ? t('home:starting') : t('home:startWorkout')}
                onPress={handlePress}
                disabled={isStarting}
              />
            )}

            <DeloadBanner
              status={deload.status}
              activeUntil={deload.activeUntil}
              onAccept={deload.accept}
              onDismiss={deload.dismiss}
              language={i18n.language}
              t={t}
            />

            <WeeklyFrequency history={history} t={t} />

            <Text variant="caption" color="textSecondary">
              {t('home:history')}
            </Text>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <WeekSectionHeader
            weekStart={section.weekStart}
            count={section.count}
            expanded={isWeekExpanded(section.key)}
            onToggle={() => toggleWeek(section.key)}
            language={i18n.language}
            t={t}
          />
        )}
        renderItem={({ item }) => (
          <HistoryRow
            item={item}
            language={i18n.language}
            t={t}
            onPress={() => router.push(`/workout/${item.id}`)}
          />
        )}
        ListEmptyComponent={
          <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
            <Text variant="body" color="textSecondary">
              {t('home:noWorkouts')}
            </Text>
          </Card>
        }
      />
    </View>
  );
}

type TodayPlanCardProps = {
  nextRotation: NextRotationPreview;
  isStarting: boolean;
  onPress: () => void;
  onViewPlan: () => void;
  t: TFunc;
};

// The "what's waiting for me today" preview — see annotation 1 in the design
// audit: startWorkoutSession already computes the same rotation entry
// internally, but the user previously only found out which day it was after
// pressing Start. previewNextRotation surfaces it here read-only.
function TodayPlanCard({ nextRotation, isStarting, onPress, onViewPlan, t }: TodayPlanCardProps) {
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 14,
        overflow: 'hidden',
        marginBottom: spacing.lg,
      }}
    >
      {/* Placeholder neutral accent — TodayPlanCard is fully rebuilt as WorkoutHero in the redesign pass */}
      <View style={{ width: 4, backgroundColor: '#575B55' }} />
      <View style={{ flex: 1, padding: spacing.md }}>
        <Text
          variant="caption"
          color="textSecondary"
          style={{ textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600', marginBottom: spacing.sm }}
        >
          {t('home:next')}
        </Text>

        <Text style={{ fontSize: 26, lineHeight: 30, fontWeight: '700', color: colors.textPrimary }}>
          {t(`workout:rotationLabel.${nextRotation.key}`)}
        </Text>

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: spacing.xs,
            marginTop: spacing.sm,
            marginBottom: spacing.sm,
          }}
        >
          {orderMuscleNamesByStatus(nextRotation.muscleNames, nextRotation.muscleStatus).map((name) => (
            <MusclePill key={name} name={name} status={nextRotation.muscleStatus} t={t} />
          ))}
        </View>

        <Text variant="caption" color="textTertiary" style={{ marginBottom: spacing.md }}>
          {t('home:exerciseRange')} · {t('home:autoSelected')}
        </Text>

        <Button
          label={isStarting ? t('home:starting') : t('home:startWorkout')}
          onPress={onPress}
          disabled={isStarting}
        />

        <Pressable
          onPress={onViewPlan}
          hitSlop={8}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            minHeight: 44,
            marginTop: spacing.xs,
          }}
        >
          <EyeIcon size={14} color={colors.textSecondary} />
          <Text variant="caption" color="textSecondary" style={{ fontWeight: '500' }}>
            {t('home:viewPlan')} · {t('home:exerciseRange')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

type MusclePillProps = {
  name: string;
  status: MuscleHeatmapEntry[];
  t: TFunc;
};

// 'fresh' renders as a plain neutral pill (unchanged from before muscleStatus
// existed) — it's the expected default for a Push/Pull/Legs rotation, so
// calling it out explicitly on every pill is exactly the "13 identical Fresh
// chips" pattern ALGORITHM.md §7b's reverted first attempt read as noise.
// Scoping to today's 3 muscles plus only ever surfacing the *exceptions*
// (recovering/fatigued) keeps a fresh install's card unchanged and only adds
// a signal when there's something worth the user's attention.
function MusclePill({ name, status, t }: MusclePillProps) {
  const label = t(`muscleGroups:${name}`, { defaultValue: name });
  const bucket = status.find((entry) => entry.muscleName === name)?.bucket ?? 'fresh';

  if (bucket === 'fresh') {
    return <Pill tone="neutral" label={label} />;
  }

  const tone = bucket === 'fatigued' ? 'danger' : 'warning';
  return <Pill tone={tone} label={`${label} · ${t(`home:muscleStatus.${bucket}`)}`} />;
}

type DeloadBannerProps = {
  status: DeloadStatus;
  activeUntil: Date | null;
  onAccept: () => void;
  onDismiss: () => void;
  language: string;
  t: TFunc;
};

// Rule-based deload recommendation (ALGORITHM.md §1h) — deliberately
// surfaced here rather than applied silently: a
// week-long volume/intensity cut is a big enough change that it needs an
// explicit opt-in, unlike the light per-session feedback nudges elsewhere in
// the algorithm. Renders nothing for 'none'.
function DeloadBanner({ status, activeUntil, onAccept, onDismiss, language, t }: DeloadBannerProps) {
  if (status === 'none') return null;

  if (status === 'active') {
    return (
      <Card style={{ marginBottom: spacing.lg, borderColor: colors.primary, borderWidth: 1 }}>
        <Text variant="body" style={{ fontWeight: '600', marginBottom: spacing.xs }}>
          {t('home:deload.active')}
        </Text>
        <Text variant="caption" color="textSecondary">
          {t('home:deload.activeMessage', {
            date: activeUntil ? activeUntil.toLocaleDateString(language) : '',
          })}
        </Text>
      </Card>
    );
  }

  return (
    <Card style={{ marginBottom: spacing.lg, borderColor: colors.primary, borderWidth: 1 }}>
      <Text variant="body" style={{ fontWeight: '600', marginBottom: spacing.xs }}>
        {t('home:deload.title')}
      </Text>
      <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.md }}>
        {t('home:deload.message')}
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Button label={t('home:deload.accept')} onPress={onAccept} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t('home:deload.dismiss')} variant="secondary" onPress={onDismiss} />
        </View>
      </View>
    </Card>
  );
}

type WeeklyFrequencyProps = {
  history: CompletedSessionSummary[];
  t: TFunc;
};

// Lightweight motivation loop under the 2x/week retention metric the app's
// training logic already targets (MUSCLE_GROUP_ROTATION.length) — see
// annotation 2 in the design audit.
function WeeklyFrequency({ history, t }: WeeklyFrequencyProps) {
  const now = new Date();
  const weekStart = getWeekStart(now);
  const weekDates = Array.from(
    { length: 7 },
    (_, i) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i),
  );
  const goal = MUSCLE_GROUP_ROTATION.length;
  const sessionsThisWeek = history.filter((session) =>
    weekDates.some((date) => isSameDay(date, session.startedAt)),
  ).length;

  return (
    <View style={{ marginBottom: spacing.xl }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: spacing.sm,
        }}
      >
        <Text variant="caption" color="textSecondary">
          {t('home:weeklyFrequency')}
        </Text>
        <Text variant="caption" style={{ color: colors.success, fontWeight: '600' }}>
          {t('home:weeklyProgress', { done: sessionsThisWeek, total: goal })}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {weekDates.map((date, index) => {
          const done = history.some((session) => isSameDay(session.startedAt, date));
          const isToday = isSameDay(date, now);

          return (
            <View key={index} style={{ flex: 1, alignItems: 'center', gap: 5 }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: done ? colors.success : colors.surfaceRaised,
                  borderWidth: done ? 0 : isToday ? 2 : 1,
                  borderColor: done ? undefined : isToday ? colors.primary : colors.border,
                  borderStyle: !done && isToday ? 'dashed' : 'solid',
                }}
              >
                {done && <CheckIcon size={12} color={colors.background} />}
              </View>
              <Text
                style={{
                  fontSize: 10,
                  color: !done && isToday ? colors.primary : colors.textTertiary,
                  fontWeight: !done && isToday ? '600' : '400',
                }}
              >
                {t(`home:weekday.${WEEKDAY_KEYS[index]}`)}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

type WeekSectionHeaderProps = {
  weekStart: Date;
  count: number;
  expanded: boolean;
  onToggle: () => void;
  language: string;
  t: TFunc;
};

function WeekSectionHeader({ weekStart, count, expanded, onToggle, language, t }: WeekSectionHeaderProps) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: spacing.xs,
        marginTop: spacing.xs,
      }}
    >
      <Text
        variant="caption"
        color="textSecondary"
        style={{ fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }}
      >
        {formatWeekRangeLabel(weekStart, language, t)}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        {!expanded && <Pill tone="neutral" label={t('home:historyWeek.count', { count })} />}
        <View style={{ transform: [{ rotate: expanded ? '90deg' : '0deg' }] }}>
          <ChevronIcon size={16} color={colors.textTertiary} />
        </View>
      </View>
    </Pressable>
  );
}

type HistoryRowProps = {
  item: CompletedSessionSummary;
  language: string;
  t: TFunc;
  onPress: () => void;
};

function HistoryRow({ item, language, t, onPress }: HistoryRowProps) {
  const [pressed, setPressed] = useState(false);
  const duration = formatDuration(item.startedAt, item.endedAt, t);
  const rotationKey = matchRotationKey(item.muscleGroupNames);
  const title = rotationKey
    ? t(`workout:rotationLabel.${rotationKey}`)
    : translateMuscleGroupNames(t, item.muscleGroupNames);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{ opacity: pressed ? 0.7 : 1 }}
    >
      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {rotationKey && (
          <View
            style={{
              width: 3,
              height: 38,
              borderRadius: radii.pill,
              backgroundColor: '#575B55',
              marginRight: spacing.md,
            }}
          />
        )}
        <View style={{ flex: 1, paddingRight: spacing.sm }}>
          <Text variant="body">{title}</Text>
          <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
            {item.startedAt.toLocaleDateString(language)}
            {duration ? ` · ${duration}` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 17, lineHeight: 20, fontWeight: '700', color: colors.textPrimary }}>
            {Math.round(item.totalVolumeKg).toLocaleString(language)}
          </Text>
          <Text variant="caption" color="textTertiary" style={{ fontSize: 11, marginTop: 1 }}>
            {t('home:volumeUnit')}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}

function formatDuration(startedAt: Date, endedAt: Date | null, t: TFunc): string | null {
  if (!endedAt) return null;
  const minutes = Math.round((endedAt.getTime() - startedAt.getTime()) / 60000);
  if (minutes <= 0) return null;
  return t('home:durationMinutes', { minutes });
}
