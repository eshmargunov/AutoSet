import { useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { StarIcon } from '@/components/ui/StarIcon';
import { Text } from '@/components/ui/Text';
import { colors, radii, spacing } from '@/theme/tokens';

import type { WorkoutHighlightData } from '../highlight';

type TFunc = ReturnType<typeof useTranslation>['t'];

type Props = {
  highlights: WorkoutHighlightData[];
};

// Earned moments for a finished workout (design handoff §16/§17/§18), shown
// on the Summary screen between the metrics row and the subjective feedback
// picker, and reused as-is inside HomeStateHero's completed_today state.
// Muted success surface, matching the "New PR" banner ActiveExerciseCard
// already shows mid-workout — same visual language, not a second one.
// Renders nothing when there are no highlights rather than a placeholder
// ("if nothing meaningful happened, omit the block entirely"). Two or more
// (e.g. PRs on two different exercises in the same session) page through a
// swipeable carousel instead of only showing the single biggest one.
export function WorkoutHighlight({ highlights }: Props) {
  const { t } = useTranslation(['workout', 'common', 'exercises']);
  if (highlights.length === 0) return null;

  if (highlights.length === 1) {
    return <HighlightCard highlight={highlights[0]} t={t} />;
  }

  return <HighlightCarousel highlights={highlights} t={t} />;
}

function HighlightCarousel({ highlights, t }: { highlights: WorkoutHighlightData[]; t: TFunc }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (width === 0) return;
    setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  }

  return (
    <View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={handleScroll}
            scrollEventThrottle={16}
          >
            {highlights.map((highlight, i) => (
              <View key={highlightKey(highlight, i)} style={{ width }}>
                <HighlightCard highlight={highlight} t={t} />
              </View>
            ))}
          </ScrollView>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: spacing.xs }}>
        {highlights.map((highlight, i) => (
          <View
            key={highlightKey(highlight, i)}
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: i === index ? colors.success : colors.border,
            }}
          />
        ))}
      </View>
    </View>
  );
}

function highlightKey(highlight: WorkoutHighlightData, index: number): string {
  return highlight.type === 'consistency' ? `consistency-${index}` : `${highlight.type}-${highlight.exerciseId}`;
}

function HighlightCard({ highlight, t }: { highlight: WorkoutHighlightData; t: TFunc }) {
  let title: string;
  let detail: string;
  let delta: string;

  if (highlight.type === 'consistency') {
    title = t('workout:summary.highlight.consistencyTitle');
    detail = t('workout:summary.highlight.consistencyDetail', { count: highlight.workoutsThisWeek });
    delta = t('workout:summary.highlight.consistencyMessage');
  } else {
    const exerciseName = t(`exercises:${highlight.exerciseId}`, { defaultValue: highlight.exerciseName });
    const isPersonalBest = highlight.type === 'personal_best';
    title = t(isPersonalBest ? 'workout:summary.highlight.personalBestTitle' : 'workout:summary.highlight.progressionTitle');
    detail = t('workout:summary.highlight.detail', { exercise: exerciseName, weight: highlight.weightKg, unit: t('common:kg') });
    delta = t(isPersonalBest ? 'workout:summary.highlight.personalBestDelta' : 'workout:summary.highlight.progressionDelta', {
      delta: highlight.deltaKg,
      unit: t('common:kg'),
    });
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        backgroundColor: colors.successMuted,
        borderWidth: 1,
        borderColor: colors.success,
        borderRadius: radii.card,
        padding: spacing.sm,
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 10,
          backgroundColor: colors.successStrong,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <StarIcon size={20} color={colors.success} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="body" style={{ fontWeight: '700' }}>
          {title}
        </Text>
        <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
          {detail}
        </Text>
        <Text variant="caption" color="textSecondary" style={{ marginTop: 1 }}>
          {delta}
        </Text>
      </View>
    </View>
  );
}
