import type BottomSheet from '@gorhom/bottom-sheet';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Pill } from '@/components/ui/Pill';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { HomeStateHero } from '@/features/workout/components/HomeStateHero';
import { WhyExplainerSheet } from '@/features/workout/components/WhyExplainerSheet';
import { useDeloadStatus } from '@/features/workout/hooks/useDeloadStatus';
import { useHomeState } from '@/features/workout/hooks/useHomeState';
import { useHomeWorkout } from '@/features/workout/hooks/useHomeWorkout';
import { useRotationExplanation } from '@/features/workout/hooks/useRotationExplanation';
import { useWhyExplainer } from '@/features/workout/hooks/useWhyExplainer';
import { matchRotationKey, MUSCLE_GROUP_ROTATION } from '@/features/workout/rotation';
import type { CompletedSessionSummary } from '@/features/workout/types';
import { translateMuscleGroupNames } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';
import { getWeekStart, isSameDay } from '@/utils/date';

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

function getGreetingKey(date: Date): 'morning' | 'afternoon' | 'evening' {
  const hour = date.getHours();
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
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
  const { lastKey: lastRotationKey, restDaysByKey: restDaysByRotationKey } = useRotationExplanation(history);
  const whyExplainer = useWhyExplainer(user?.id, deload.status === 'active');
  const whySheetRef = useRef<BottomSheet>(null);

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

  const homeState = useHomeState({
    userId: user?.id,
    inProgressSessionId,
    history,
    nextRotation,
    deloadStatus: deload.status,
    deloadActiveUntil: deload.activeUntil,
  });

  async function handlePress() {
    if (inProgressSessionId) {
      router.push(`/workout/${inProgressSessionId}`);
      return;
    }
    const sessionId = await start();
    router.push(`/workout/${sessionId}`);
  }

  // deload_suggested's "Start adjusted workout" button has to accept the
  // recommendation first — deloadActive only actually reduces weight/volume
  // once status is 'active' (see estimateStartingWeightKg/
  // estimateTargetSetsReps), not merely 'recommended' — then start, so the
  // single button does what its label promises.
  async function handleStartAdjusted() {
    await deload.accept();
    await handlePress();
  }

  return (
    // WhyExplainerSheet is mounted as a sibling of Screen, not a descendant —
    // @gorhom/bottom-sheet's plain (non-modal) BottomSheet positions itself
    // absolute relative to its nearest parent, so nesting it inside Screen's
    // ScrollView content would anchor/clip it to the scrolling content
    // instead of the actual viewport (same reasoning as BottomLiveActivity
    // living outside Screen on the active-workout screen).
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen variant="tab" scroll contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        <AppBar
          subtitle={t(`home:greeting.${getGreetingKey(new Date())}`)}
          rightAction={
            showRefreshingIndicator ? (
              <ActivityIndicator size="small" color={colors.textSecondary} accessibilityLabel={t('home:refreshing')} />
            ) : undefined
          }
        />

        <HomeStateHero
          state={homeState}
          gender={user?.gender ?? null}
          isStarting={isStarting}
          language={i18n.language}
          onOpenWhy={() => {
            // Kicks off the example load directly from the tap, rather than
            // relying solely on WhyExplainerSheet's Sheet onChange(0) — that
            // callback exists too (for e.g. a future re-open path), but the
            // library's onChange timing around an imperative .expand() call
            // isn't guaranteed to fire before content first paints, which
            // left pages 2-3 stuck showing their loading placeholder forever
            // on some runs. load() itself is idempotent (see
            // useWhyExplainer), so calling it from both places is safe.
            whyExplainer.load();
            whySheetRef.current?.expand();
          }}
          onPress={handlePress}
          onStartAdjusted={handleStartAdjusted}
          onDismissDeload={deload.dismiss}
          onViewPlan={() => router.push('/workout/preview')}
          onViewWorkout={(sessionId) => router.push(`/workout/${sessionId}`)}
        />

        <WeeklyFrequency history={history} t={t} />

        <SectionHeader label={t('home:history')} />

        {weekGroups.length === 0 ? (
          <EmptyState compact title={t('home:noWorkouts')} />
        ) : (
          weekGroups.map((group, index) => {
            const expanded = isWeekExpanded(group.key);
            return (
              <View key={group.key} style={{ marginTop: index > 0 ? spacing.lg : 0 }}>
                <WeekSectionHeader
                  weekStart={group.weekStart}
                  count={group.data.length}
                  expanded={expanded}
                  onToggle={() => toggleWeek(group.key)}
                  language={i18n.language}
                  t={t}
                />
                {expanded && (
                  <ListGroup>
                    {group.data.map((item) => (
                      <ListRow
                        key={item.id}
                        leading={
                          matchRotationKey(item.muscleGroupNames) ? (
                            <View style={{ width: 3, height: 36, borderRadius: radii.pill, backgroundColor: colors.historyIndicator }} />
                          ) : undefined
                        }
                        title={historyTitle(item, t)}
                        subtitle={historySubtitle(item, i18n.language, t)}
                        trailing={
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                              {Math.round(item.totalVolumeKg).toLocaleString(i18n.language)}
                            </Text>
                            <Text variant="micro" color="textTertiary" style={{ marginTop: 1 }}>
                              {t('home:volumeUnit')}
                            </Text>
                          </View>
                        }
                        onPress={() => router.push(`/workout/${item.id}`)}
                      />
                    ))}
                  </ListGroup>
                )}
              </View>
            );
          })
        )}
      </Screen>

      {nextRotation && (
        <WhyExplainerSheet
          ref={whySheetRef}
          rotation={{ nextKey: nextRotation.key, lastKey: lastRotationKey, restDaysByKey: restDaysByRotationKey }}
          example={whyExplainer.state}
          language={i18n.language}
          onOpen={whyExplainer.load}
          onDone={() => whySheetRef.current?.close()}
        />
      )}
    </View>
  );
}

function historyTitle(item: CompletedSessionSummary, t: TFunc): string {
  const rotationKey = matchRotationKey(item.muscleGroupNames);
  return rotationKey ? t(`workout:rotationLabel.${rotationKey}`) : translateMuscleGroupNames(t, item.muscleGroupNames);
}

function historySubtitle(item: CompletedSessionSummary, language: string, t: TFunc): string {
  const duration = formatDuration(item.startedAt, item.endedAt, t);
  const dateLabel = item.startedAt.toLocaleDateString(language);
  return duration ? `${dateLabel} · ${duration}` : dateLabel;
}

type WeeklyFrequencyProps = {
  history: CompletedSessionSummary[];
  t: TFunc;
};

// One step below `micro` (10) — this row packs 7 columns, so it needs to be
// smaller than any shared typography variant goes; not a reusable decision.
const WEEKDAY_LABEL_FONT_SIZE = 9;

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
    <View style={{ marginTop: spacing.xl }}>
      <SectionHeader
        label={t('home:weeklyFrequency')}
        trailing={
          <Text variant="caption" style={{ color: colors.success, fontWeight: '700' }}>
            {t('home:weeklyProgress', { done: sessionsThisWeek, total: goal })}
          </Text>
        }
      />

      <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-end' }}>
        {weekDates.map((date, index) => {
          const done = history.some((session) => isSameDay(session.startedAt, date));
          const isToday = isSameDay(date, now);
          const isFuture = date.getTime() > now.getTime() && !isToday;

          // Days that haven't arrived yet recede to a small dot so the row
          // reads as "here's where you are", not seven equal-weight circles;
          // a missed past day still gets the full circle so it stays legible.
          let dotBackground: string = colors.surfaceInteractive;
          let dotBorderWidth = 0;
          if (done) dotBackground = colors.success;
          else if (isToday) dotBackground = 'transparent';

          return (
            <View key={index} style={{ flex: 1, alignItems: 'center', gap: 5 }}>
              <View
                style={
                  isFuture
                    ? { width: 5, height: 5, marginVertical: 7.5, borderRadius: radii.pill, backgroundColor: colors.textDisabled }
                    : {
                        width: 20,
                        height: 20,
                        borderRadius: radii.pill,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: dotBackground,
                        borderWidth: isToday && !done ? 1.5 : dotBorderWidth,
                        borderColor: colors.success,
                      }
                }
              >
                {done && <CheckIcon size={11} color={colors.background} />}
              </View>
              <Text
                style={{
                  fontSize: WEEKDAY_LABEL_FONT_SIZE,
                  color: isToday ? colors.textSecondary : colors.textTertiary,
                  fontWeight: isToday ? '600' : '400',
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
        marginBottom: spacing.sm,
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

function formatDuration(startedAt: Date, endedAt: Date | null, t: TFunc): string | null {
  if (!endedAt) return null;
  const minutes = Math.round((endedAt.getTime() - startedAt.getTime()) / 60000);
  if (minutes <= 0) return null;
  return t('home:durationMinutes', { minutes });
}
