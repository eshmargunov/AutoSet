import { useRouter } from 'expo-router';
import { Image, type ImageSource } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Pill } from '@/components/ui/Pill';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import type { DeloadStatus } from '@/features/workout/deload';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import type { Gender } from '@/features/profile/types';
import { useDeloadStatus } from '@/features/workout/hooks/useDeloadStatus';
import { useHomeWorkout, type NextRotationPreview } from '@/features/workout/hooks/useHomeWorkout';
import { orderMuscleNamesByStatus } from '@/features/workout/muscleHeatmap';
import type { MuscleHeatmapEntry } from '@/features/workout/muscleHeatmap';
import { matchRotationKey, MUSCLE_GROUP_ROTATION } from '@/features/workout/rotation';
import type { RotationKey } from '@/features/workout/rotation';
import type { CompletedSessionSummary } from '@/features/workout/types';
import { translateMuscleGroupNames } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

type TFunc = ReturnType<typeof useTranslation>['t'];

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

// Decorative athlete imagery for the hero card only (see
// autoset_gender_assets_package/HANDOFF_GENDERED_HERO_IMAGES.md) — grayscale,
// transparent-background cutouts, one per gender × rotation. No image is
// shown if gender is unavailable (e.g. still onboarding) rather than
// guessing.
const HERO_IMAGES: Record<Gender, Record<RotationKey, ImageSource>> = {
  male: {
    push: require('../../assets/hero/male-push.webp'),
    pull: require('../../assets/hero/male-pull.webp'),
    legs: require('../../assets/hero/male-legs.webp'),
  },
  female: {
    push: require('../../assets/hero/female-push.webp'),
    pull: require('../../assets/hero/female-pull.webp'),
    legs: require('../../assets/hero/female-legs.webp'),
  },
};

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

  return (
    <Screen variant="tab" scroll contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
      <AppBar
        subtitle={t(`home:greeting.${getGreetingKey(new Date())}`)}
        title={t('home:today')}
        titleVariant="pageTitle"
        rightAction={
          showRefreshingIndicator ? (
            <ActivityIndicator size="small" color={colors.textSecondary} accessibilityLabel={t('home:refreshing')} />
          ) : undefined
        }
      />

      {inProgressSessionId ? (
        <Button
          label={isStarting ? t('home:starting') : t('home:resumeWorkout')}
          onPress={handlePress}
          disabled={isStarting}
        />
      ) : nextRotation ? (
        <WorkoutHero
          nextRotation={nextRotation}
          gender={user?.gender ?? null}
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

      <View style={{ marginTop: spacing.xl }}>
        <DeloadBanner
          status={deload.status}
          activeUntil={deload.activeUntil}
          onAccept={deload.accept}
          onDismiss={deload.dismiss}
          language={i18n.language}
          t={t}
        />
      </View>

      <WeeklyFrequency history={history} t={t} />

      <SectionHeader label={t('home:history')} />

      {weekGroups.length === 0 ? (
        <View style={{ paddingVertical: spacing.xl, alignItems: 'center' }}>
          <Text variant="body" color="textSecondary">
            {t('home:noWorkouts')}
          </Text>
        </View>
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
                          <View style={{ width: 3, height: 36, borderRadius: radii.pill, backgroundColor: '#575B55' }} />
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

type WorkoutHeroProps = {
  nextRotation: NextRotationPreview;
  gender: Gender | null;
  isStarting: boolean;
  onPress: () => void;
  onViewPlan: () => void;
  t: TFunc;
};

// Neutral (no hue bias) so it can't pick up a color tint at low alpha the
// way the previous near-black tokens (all faintly green-leaning) did.
const HERO_CARD_BASE_COLOR = '#242424';

// The "what's waiting for me today" preview — see annotation 1 in the design
// audit: startWorkoutSession already computes the same rotation entry
// internally, but the user previously only found out which day it was after
// pressing Start. previewNextRotation surfaces it here read-only.
function WorkoutHero({ nextRotation, gender, isStarting, onPress, onViewPlan, t }: WorkoutHeroProps) {
  const heroImage = gender ? HERO_IMAGES[gender][nextRotation.key] : undefined;

  return (
    <View
      style={{
        borderRadius: radii.hero,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
        // One flat background color — same for every card, with or without
        // an image — rather than the diagonal two-tone gradient this used
        // to have. A gradient here meant the athlete cutout's transparent
        // edges had to fade into a shade that shifts across the card, which
        // banded/tinted visibly on some renderers; a single flat color is
        // both simpler and exactly matchable everywhere.
        backgroundColor: HERO_CARD_BASE_COLOR,
      }}
    >
      {heroImage && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: '46%' }}
        >
          <Image source={heroImage} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" />
          {/* Some poses (e.g. a lunge) reach lower than others and would
              otherwise sit under the Start Workout button / View plan row —
              a flat translucent block (not a gradient — gradients here were
              the source of the visible banding) keeps that row readable
              regardless of pose. */}
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: '32%',
              backgroundColor: HERO_CARD_BASE_COLOR,
              opacity: 0.8,
            }}
          />
        </View>
      )}

      <View style={{ padding: spacing.lg + 2 }}>
        <View style={heroImage ? { maxWidth: '58%' } : undefined}>
          <Text
            style={{
              fontSize: 11,
              lineHeight: 15,
              fontWeight: '700',
              letterSpacing: 1.1,
              textTransform: 'uppercase',
              color: colors.textTertiary,
            }}
          >
            {t('home:next')}
          </Text>

          <Text variant="display" style={{ marginTop: spacing.sm }}>
            {t(`workout:rotationLabel.${nextRotation.key}`)}
          </Text>

          <MuscleSummary nextRotation={nextRotation} t={t} />

          <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.sm }}>
            {t('home:exerciseRange')} · {t('home:autoSelected')}
          </Text>
        </View>

        <View style={{ marginTop: spacing.lg }}>
          <Button
            label={isStarting ? t('home:starting') : t('home:startWorkout')}
            onPress={onPress}
            disabled={isStarting}
          />
        </View>

        <Pressable
          onPress={onViewPlan}
          hitSlop={8}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            minHeight: 44,
            marginTop: spacing.xs,
          }}
        >
          <Text variant="caption" color="textSecondary" style={{ fontWeight: '500' }}>
            {t('home:viewPlan')}
          </Text>
          <ChevronIcon size={12} color={colors.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

type MuscleSummaryProps = {
  nextRotation: NextRotationPreview;
  t: TFunc;
};

// Muscle groups render as plain secondary text by default — a Pill is only
// spent on the exceptional cases (recovering/fatigued) so it stays a real
// signal instead of the "13 identical Fresh chips" noise a first attempt at
// this ran into (see ALGORITHM.md §7b).
function MuscleSummary({ nextRotation, t }: MuscleSummaryProps) {
  const ordered = orderMuscleNamesByStatus(nextRotation.muscleNames, nextRotation.muscleStatus);
  const plain: string[] = [];
  const exceptional: { name: string; bucket: 'recovering' | 'fatigued' }[] = [];

  for (const name of ordered) {
    const bucket = bucketFor(nextRotation.muscleStatus, name);
    if (bucket === 'fresh') {
      plain.push(t(`muscleGroups:${name}`, { defaultValue: name }));
    } else {
      exceptional.push({ name, bucket });
    }
  }

  return (
    <>
      {plain.length > 0 && (
        <Text variant="body" color="textSecondary" style={{ marginTop: spacing.xs }}>
          {plain.join(' · ')}
        </Text>
      )}
      {exceptional.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
          {exceptional.map(({ name, bucket }) => (
            <Pill
              key={name}
              tone={bucket === 'fatigued' ? 'danger' : 'warning'}
              label={`${t(`muscleGroups:${name}`, { defaultValue: name })} · ${t(`home:muscleStatus.${bucket}`)}`}
            />
          ))}
        </View>
      )}
    </>
  );
}

function bucketFor(status: MuscleHeatmapEntry[], name: string): MuscleHeatmapEntry['bucket'] {
  return status.find((entry) => entry.muscleName === name)?.bucket ?? 'fresh';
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
      <Callout tone="neutral" title={t('home:deload.active')}>
        {t('home:deload.activeMessage', {
          date: activeUntil ? activeUntil.toLocaleDateString(language) : '',
        })}
      </Callout>
    );
  }

  return (
    <Callout
      tone="warning"
      title={t('home:deload.title')}
      action={
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button label={t('home:deload.accept')} onPress={onAccept} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={t('home:deload.dismiss')} variant="secondary" onPress={onDismiss} />
          </View>
        </View>
      }
    >
      {t('home:deload.message')}
    </Callout>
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
                    ? { width: 5, height: 5, marginVertical: 7.5, borderRadius: 3, backgroundColor: colors.textDisabled }
                    : {
                        width: 20,
                        height: 20,
                        borderRadius: 10,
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
                  fontSize: 9,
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
