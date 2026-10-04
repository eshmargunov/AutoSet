import { Image, type ImageSource } from 'expo-image';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { Pill } from '@/components/ui/Pill';
import { Text } from '@/components/ui/Text';
import type { Gender } from '@/features/profile/types';
import { colors, radii, spacing } from '@/theme/tokens';
import { tCount } from '@/i18n';

import type { HomeState } from '../homeState';
import type { MuscleHeatmapEntry } from '../muscleHeatmap';
import { orderMuscleNamesByStatus } from '../muscleHeatmap';
import type { NextRotationPreview } from '../hooks/useHomeWorkout';
import { FULL_BODY_DISPLAY_CLUSTERS } from '../rotation';
import type { SessionPlanKey } from '../rotation';
import { FULL_BODY_SESSION_EXERCISES } from '../scoring';
import { WorkoutHighlight } from './WorkoutHighlight';

type TFunc = ReturnType<typeof useTranslation>['t'];

// Decorative athlete imagery for the ready/deload hero variants only (see
// autoset_gender_assets_package/HANDOFF_GENDERED_HERO_IMAGES.md) — grayscale,
// transparent-background cutouts, one per gender × rotation. No image is
// shown if gender is unavailable (e.g. still onboarding) rather than
// guessing.
// Partial over the plan keys: the full-body plan has no cutout of its own,
// so its card renders image-less — the same path a card already takes while
// gender is still unknown, rather than borrowing a rotation day's athlete.
const HERO_IMAGES: Record<Gender, Partial<Record<SessionPlanKey, ImageSource>>> = {
  male: {
    push: require('../../../../assets/hero/male-push.webp'),
    pull: require('../../../../assets/hero/male-pull.webp'),
    legs: require('../../../../assets/hero/male-legs.webp'),
  },
  female: {
    push: require('../../../../assets/hero/female-push.webp'),
    pull: require('../../../../assets/hero/female-pull.webp'),
    legs: require('../../../../assets/hero/female-legs.webp'),
  },
};

type Props = {
  state: HomeState;
  gender: Gender | null;
  isStarting: boolean;
  language: string;
  // Opens the "Why this workout" sheet (design_handoff_algo_why_rotation).
  // The sheet itself is mounted at the Home screen level, as a sibling to
  // Screen's ScrollView rather than nested inside this card — @gorhom/
  // bottom-sheet's plain (non-modal) BottomSheet positions itself absolute
  // relative to its nearest parent, so mounting it inside RotationHeroCard
  // (overflow: hidden, card-sized) or inside scrollable content (position
  // relative to the scrolling content, not the viewport) both clip/misplace
  // it instead of a real edge-to-edge, viewport-pinned sheet. Only read by
  // the ready/deload_suggested/deload_active cases (RotationHeroCard), which
  // are the only ones with a rotation to explain.
  onOpenWhy: () => void;
  // Starts a fresh session, or resumes the in-progress one — Home's existing
  // handlePress already branches on that internally, so every state that
  // leads to "get me into a workout" shares this one callback.
  onPress: () => void;
  // deload_suggested's primary action has to do two things atomically:
  // accept the recommendation (so deloadActive actually reduces volume/
  // weight downstream — see estimateStartingWeightKg/estimateTargetSetsReps)
  // and then start. A plain onPress here would start a normal, non-reduced
  // session despite the "adjusted" framing.
  onStartAdjusted: () => void;
  onDismissDeload: () => void;
  onViewPlan: () => void;
  onViewWorkout: (sessionId: number) => void;
};

// One dominant Home surface whose content reflects what the user is
// actually doing (design handoff §4/§5/§20) — stable footprint, content
// swaps by state instead of stacking a hero card plus a competing banner.
export function HomeStateHero({
  state,
  gender,
  isStarting,
  language,
  onOpenWhy,
  onPress,
  onStartAdjusted,
  onDismissDeload,
  onViewPlan,
  onViewWorkout,
}: Props) {
  const { t } = useTranslation(['home', 'workout', 'muscleGroups', 'common', 'exercises', 'catalog']);

  switch (state.type) {
    case 'ready':
      return (
        <RotationHeroCard rotation={state.rotation} gender={gender} t={t} language={language} onOpenWhy={onOpenWhy}>
          <View style={{ marginTop: spacing.lg }}>
            <Button label={isStarting ? t('home:starting') : t('home:startWorkout')} onPress={onPress} disabled={isStarting} />
          </View>
          <ViewPlanLink onPress={onViewPlan} t={t} />
        </RotationHeroCard>
      );

    case 'deload_suggested':
      return (
        <RotationHeroCard
          rotation={state.rotation}
          gender={gender}
          t={t}
          language={language}
          onOpenWhy={onOpenWhy}
          titleOverride={t('home:hero.deloadSuggestedTitle', { rotation: t(`workout:rotationLabel.${state.rotation.key}`) })}
          message={t('home:hero.deloadSuggestedMessage')}
        >
          <View style={{ marginTop: spacing.lg }}>
            <Button
              label={isStarting ? t('home:starting') : t('home:hero.startAdjustedWorkout')}
              onPress={onStartAdjusted}
              disabled={isStarting}
            />
          </View>
          <Pressable
            onPress={onDismissDeload}
            hitSlop={8}
            accessibilityRole="button"
            style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: spacing.xs }}
          >
            <Text variant="caption" color="textSecondary" style={{ fontWeight: '500' }}>
              {t('home:deload.dismiss')}
            </Text>
          </Pressable>
        </RotationHeroCard>
      );

    case 'deload_active':
      return (
        <RotationHeroCard
          rotation={state.rotation}
          gender={gender}
          t={t}
          language={language}
          onOpenWhy={onOpenWhy}
          titleOverride={t('home:hero.deloadActiveTitle', { rotation: t(`workout:rotationLabel.${state.rotation.key}`) })}
          caption={t('home:hero.deloadActiveCaption')}
          message={t('home:hero.deloadActiveMessage', {
            date: state.activeUntil ? state.activeUntil.toLocaleDateString(language) : '',
          })}
        >
          <View style={{ marginTop: spacing.lg }}>
            <Button label={isStarting ? t('home:starting') : t('home:startWorkout')} onPress={onPress} disabled={isStarting} />
          </View>
        </RotationHeroCard>
      );

    case 'in_progress': {
      const title = state.rotationKey ? t(`workout:rotationLabel.${state.rotationKey}`) : t('workout:inProgress');
      return (
        <PlainHeroCard>
          <Text variant="sectionLabel" color="textTertiary" style={{ textTransform: 'uppercase' }}>
            {t('home:hero.inProgressEyebrow')}
          </Text>
          <Text variant="display" style={{ marginTop: spacing.sm }}>
            {t(`exercises:${state.exerciseId}`, { defaultValue: state.exerciseName })}
          </Text>
          <Text variant="body" color="textSecondary" style={{ marginTop: spacing.xs }}>
            {t('workout:exerciseProgress', { current: state.exerciseIndex, total: state.exerciseTotal })} ·{' '}
            {t('workout:setProgress', { current: state.setIndex, total: state.setTotal })}
          </Text>
          <View style={{ marginTop: spacing.md, height: 4, borderRadius: radii.pill, backgroundColor: colors.border, overflow: 'hidden' }}>
            <View
              style={{
                width: `${Math.min(100, Math.round(((state.exerciseIndex - 1) / Math.max(1, state.exerciseTotal)) * 100))}%`,
                height: '100%',
                backgroundColor: colors.primary,
              }}
            />
          </View>
          <View style={{ marginTop: spacing.lg }}>
            <Button label={t('home:hero.continueWorkout')} onPress={onPress} />
          </View>
          <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.sm, textAlign: 'center' }}>
            {t('home:hero.startedAt', {
              rotation: title,
              time: state.startedAt.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' }),
            })}
          </Text>
        </PlainHeroCard>
      );
    }

    case 'completed_today': {
      const title = state.rotationKey ? t(`workout:rotationLabel.${state.rotationKey}`) : t('workout:completedWorkout');
      const stats = { durationMinutes: state.durationMinutes, totalSets: state.totalSets, totalVolumeKg: state.totalVolumeKg };
      return (
        <PlainHeroCard>
          <Text variant="sectionLabel" color="textTertiary" style={{ textTransform: 'uppercase' }}>
            {t('home:hero.doneEyebrow')}
          </Text>
          <Text variant="display" style={{ marginTop: spacing.sm }}>
            {t('home:hero.doneTitle', { rotation: title })}
          </Text>
          <Text variant="body" color="textSecondary" style={{ marginTop: spacing.xs }}>
            {t('home:durationMinutes', { minutes: stats.durationMinutes })} ·{' '}
            {tCount(t, language, 'workout:setsCount', stats.totalSets)} ·{' '}
            {Math.round(stats.totalVolumeKg).toLocaleString(language)} {t('common:kg')}
          </Text>
          {state.highlights.length > 0 && (
            <View style={{ marginTop: spacing.md }}>
              <WorkoutHighlight highlights={state.highlights} />
            </View>
          )}
          <Pressable
            onPress={() => onViewWorkout(state.sessionId)}
            hitSlop={8}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, marginTop: spacing.md }}
          >
            <Text variant="caption" color="textSecondary" style={{ fontWeight: '500' }}>
              {t('home:hero.viewWorkout')}
            </Text>
            <ChevronIcon size={12} color={colors.textSecondary} />
          </Pressable>
        </PlainHeroCard>
      );
    }

    case 'neutral':
    default:
      return (
        <PlainHeroCard>
          <Text variant="sectionLabel" color="textTertiary" style={{ textTransform: 'uppercase' }}>
            {t('home:hero.neutralEyebrow')}
          </Text>
          <Text variant="body" color="textSecondary" style={{ marginTop: spacing.sm }}>
            {t('home:hero.neutralMessage')}
          </Text>
          <View style={{ marginTop: spacing.lg }}>
            <Button label={isStarting ? t('home:starting') : t('home:startWorkout')} onPress={onPress} disabled={isStarting} />
          </View>
        </PlainHeroCard>
      );
  }
}

function ViewPlanLink({ onPress, t }: { onPress: () => void; t: TFunc }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 44, marginTop: spacing.xs }}
    >
      <Text variant="caption" color="textSecondary" style={{ fontWeight: '500' }}>
        {t('home:viewPlan')}
      </Text>
      <ChevronIcon size={12} color={colors.textSecondary} />
    </Pressable>
  );
}

type RotationHeroCardProps = {
  rotation: NextRotationPreview;
  gender: Gender | null;
  t: TFunc;
  language: string;
  onOpenWhy: () => void;
  titleOverride?: string;
  caption?: string;
  message?: string;
  children: React.ReactNode;
};

// The ready/deload_suggested/deload_active hero look — rotation title,
// muscle summary, gendered image. deload variants swap in a different
// title/caption/message but keep the same card so "today" never reads as a
// jump-cut to a different UI, just a different message on the same surface.
function RotationHeroCard({ rotation, gender, t, language, onOpenWhy, titleOverride, caption, message, children }: RotationHeroCardProps) {
  const heroImage = gender ? HERO_IMAGES[gender][rotation.key] : undefined;

  return (
    <View
      style={{
        borderRadius: radii.hero,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
        backgroundColor: colors.surfaceHero,
      }}
    >
      {heroImage && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: '46%' }}>
          <Image source={heroImage} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" />
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: '32%',
              backgroundColor: colors.surfaceHero,
              opacity: 0.8,
            }}
          />
        </View>
      )}

      {/* Deliberately the quietest element on the card — not a filled
          button, doesn't compete with the number/title/primary action (see
          design_handoff_algo_why_rotation/README.md). hitSlop brings the
          tap target to 44px despite the visual mark staying tiny. */}
      <Pressable
        onPress={onOpenWhy}
        hitSlop={14}
        accessibilityRole="button"
        accessibilityLabel={t('home:why.open')}
        style={{
          position: 'absolute',
          top: spacing.md,
          right: spacing.md,
          zIndex: 1,
          width: 17,
          height: 17,
          borderRadius: radii.pill,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="micro" color="textSecondary" style={{ fontWeight: '700', lineHeight: 12 }}>
          ?
        </Text>
      </Pressable>

      <View style={{ padding: spacing.lg + 2 }}>
        <View style={heroImage ? { maxWidth: '58%' } : undefined}>
          <Text variant="sectionLabel" color="textTertiary" style={{ textTransform: 'uppercase' }}>
            {t('home:today')}
          </Text>

          <Text variant="display" style={{ marginTop: spacing.sm }}>
            {titleOverride ?? t(`workout:rotationLabel.${rotation.key}`)}
          </Text>

          {caption && (
            <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.xs }}>
              {caption}
            </Text>
          )}

          {!titleOverride && <MuscleSummary rotation={rotation} t={t} />}

          {message ? (
            <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.sm }}>
              {message}
            </Text>
          ) : (
            <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.sm }}>
              {rotation.key === 'full_body'
                ? tCount(t, language, 'workout:preview.exercisesCount', FULL_BODY_SESSION_EXERCISES)
                : t('home:exerciseRange')}{' '}
              · {t('home:autoSelected')}
            </Text>
          )}
        </View>

        {children}
      </View>
    </View>
  );
}

function PlainHeroCard({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        borderRadius: radii.hero,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        padding: spacing.lg + 2,
      }}
    >
      {children}
    </View>
  );
}

type MuscleSummaryProps = {
  rotation: NextRotationPreview;
  t: TFunc;
};

// Muscle groups render as plain secondary text by default — a Pill is only
// spent on the exceptional cases (recovering/fatigued) so it stays a real
// signal instead of the "13 identical Fresh chips" noise a first attempt at
// this ran into (see ALGORITHM.md §7b).
function MuscleSummary({ rotation, t }: MuscleSummaryProps) {
  // Full body touches nine muscle groups — naming them all is the "wall of
  // identical chips" ALGORITHM.md §7b reverted, just as a run-on text line.
  // Six coarse body regions say the same thing in one readable line, and the
  // recovery exceptions collapse into a single count (at the once-a-week
  // frequency this plan is for there are none at all; back-to-back sessions
  // are what surface it).
  if (rotation.key === 'full_body') {
    const exceptions = rotation.muscleStatus.filter((entry) => entry.bucket !== 'fresh');
    const hasFatigued = exceptions.some((entry) => entry.bucket === 'fatigued');
    return (
      <>
        <Text variant="body" color="textSecondary" style={{ marginTop: spacing.xs }}>
          {FULL_BODY_DISPLAY_CLUSTERS.map((cluster) => t(`catalog:muscleClusters.${cluster}`)).join(' · ')}
        </Text>
        {exceptions.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
            <Pill
              tone={hasFatigued ? 'warning' : 'neutral'}
              label={t('home:muscleStatus.someRecovering', { n: exceptions.length })}
            />
          </View>
        )}
      </>
    );
  }

  const ordered = orderMuscleNamesByStatus(rotation.muscleNames, rotation.muscleStatus);
  const plain: string[] = [];
  const exceptional: { name: string; bucket: 'recovering' | 'fatigued' }[] = [];

  for (const name of ordered) {
    const bucket = bucketFor(rotation.muscleStatus, name);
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
              // Fatigue is information, not a failure state (design handoff
              // §13): fatigued gets the lighter warning accent, recovering
              // (still normal) stays neutral — neither uses danger.
              tone={bucket === 'fatigued' ? 'warning' : 'neutral'}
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
