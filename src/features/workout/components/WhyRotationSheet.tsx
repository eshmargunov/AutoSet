import type BottomSheet from '@gorhom/bottom-sheet';
import { forwardRef } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { InfoIcon } from '@/components/ui/InfoIcon';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { tCount } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

import { MUSCLE_GROUP_ROTATION, type RotationKey } from '../rotation';
import type { RestDaysByRotationKey } from '../rotationExplanation';

type TFunc = ReturnType<typeof useTranslation>['t'];

type Props = {
  nextKey: RotationKey;
  lastKey: RotationKey | null;
  restDaysByKey: RestDaysByRotationKey;
  language: string;
};

// Rest bars are a relative visualization ("more rested" reads as "longer
// bar"), not a precise scale — capped so a group that's gone untrained for
// weeks doesn't dwarf the others into invisible slivers, and floored so a
// same-day/yesterday bar still reads as a bar rather than nothing.
const REST_BAR_CAP_DAYS = 10;
const REST_BAR_MIN_PERCENT = 10;

function restBarWidthPercent(days: number | null): number {
  if (days === null) return 100;
  return Math.min(100, Math.max(REST_BAR_MIN_PERCENT, Math.round((days / REST_BAR_CAP_DAYS) * 100)));
}

function formatDaysAgo(t: TFunc, language: string, days: number | null): string {
  if (days === null) return t('home:why.notTrainedYet');
  if (days === 0) return t('home:why.today');
  if (days === 1) return t('home:why.yesterday');
  return tCount(t, language, 'home:why.daysAgo', days);
}

// The explanation sheet behind the quiet "?" mark on the Home rotation card
// (design_handoff_algo_why_rotation). Purely presentational — every value it
// shows (nextKey, lastKey, restDaysByKey) is handed in from data the Home
// screen already fetched (previewNextRotation + history), no new selection
// logic lives here. See that handoff's README for the "honesty" rule this
// follows: the cycle is the reason for today's rotation, rest days are
// illustration of a side effect, not the criterion.
export const WhyRotationSheet = forwardRef<BottomSheet, Props>(function WhyRotationSheet(
  { nextKey, lastKey, restDaysByKey, language },
  ref,
) {
  const { t } = useTranslation(['home', 'workout']);

  const nextIndex = MUSCLE_GROUP_ROTATION.findIndex((entry) => entry.key === nextKey);
  const afterNextKey = MUSCLE_GROUP_ROTATION[(nextIndex + 1) % MUSCLE_GROUP_ROTATION.length].key;
  const cycleLabel = MUSCLE_GROUP_ROTATION.map((entry) => t(`workout:rotationLabel.${entry.key}`)).join(' → ');
  const nextLabel = t(`workout:rotationLabel.${nextKey}`);

  return (
    // scrollable: Russian labels/footnote text can wrap to more lines than
    // the illustrative design mock, and BottomSheetView (the non-scrollable
    // default) silently clips anything past the snap point with no way to
    // reach it — see Sheet.tsx's own note on why ExerciseFilterSheet needs
    // the same flag.
    <Sheet ref={ref} snapPoints={['46%']} scrollable>
      <Text variant="sectionTitle">{t('home:why.title', { rotation: nextLabel })}</Text>
      <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs, marginBottom: spacing.md }}>
        {lastKey
          ? t('home:why.leadWithLast', { cycle: cycleLabel, last: t(`workout:rotationLabel.${lastKey}`), next: nextLabel })
          : t('home:why.leadFirst', { cycle: cycleLabel, next: nextLabel })}
      </Text>

      <CycleRow lastKey={lastKey} nextKey={nextKey} afterNextKey={afterNextKey} t={t} />

      <Text
        variant="sectionLabel"
        color="textTertiary"
        style={{ textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.sm }}
      >
        {t('home:why.restHeader')}
      </Text>
      {MUSCLE_GROUP_ROTATION.map((entry) => (
        <RestRow
          key={entry.key}
          label={t(`workout:rotationLabel.${entry.key}`)}
          days={restDaysByKey[entry.key]}
          highlighted={entry.key === nextKey}
          language={language}
          t={t}
        />
      ))}

      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginTop: spacing.md }}>
        <View style={{ marginTop: 2 }}>
          <InfoIcon size={13} color={colors.textTertiary} />
        </View>
        <Text variant="caption" color="textTertiary" style={{ flex: 1 }}>
          {t('home:why.footnote')}
        </Text>
      </View>
    </Sheet>
  );
});

type CycleRowProps = {
  lastKey: RotationKey | null;
  nextKey: RotationKey;
  afterNextKey: RotationKey;
  t: TFunc;
};

// The "главная причина" block — prev → current → next chips, current
// highlighted with primary fill. `lastKey` is omitted (not backfilled with
// the canonical cycle predecessor) when there's no completed session yet,
// since claiming a "prev" group would misstate what actually happened.
function CycleRow({ lastKey, nextKey, afterNextKey, t }: CycleRowProps) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm - 1,
        padding: spacing.md - 1,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.borderSubtle,
        borderRadius: radii.control,
        marginBottom: spacing.md,
      }}
    >
      {lastKey && (
        <>
          <CycleChip label={t(`workout:rotationLabel.${lastKey}`)} tone="secondary" />
          <CycleArrow />
        </>
      )}
      <CycleChip label={t(`workout:rotationLabel.${nextKey}`)} tone="current" />
      <CycleArrow />
      <CycleChip label={t(`workout:rotationLabel.${afterNextKey}`)} tone="tertiary" />
    </View>
  );
}

function CycleArrow() {
  return <ChevronIcon size={14} color={colors.textTertiary} />;
}

type CycleChipProps = {
  label: string;
  tone: 'current' | 'secondary' | 'tertiary';
};

function CycleChip({ label, tone }: CycleChipProps) {
  const backgroundColor = tone === 'current' ? colors.primary : colors.surfaceInteractive;
  const color = tone === 'current' ? colors.onPrimary : tone === 'secondary' ? colors.textSecondary : colors.textTertiary;

  return (
    <View style={{ backgroundColor, borderRadius: radii.control - 6, paddingHorizontal: spacing.sm + 2, paddingVertical: spacing.xs + 1 }}>
      <Text variant="caption" style={{ color, fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

type RestRowProps = {
  label: string;
  days: number | null;
  highlighted: boolean;
  language: string;
  t: TFunc;
};

function RestRow({ label, days, highlighted, language, t }: RestRowProps) {
  const widthPercent = restBarWidthPercent(days);
  const fillColor = highlighted ? colors.primary : colors.textDisabled;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md - 1, marginTop: spacing.sm }}>
      <Text variant="bodyStrong" color={highlighted ? 'textPrimary' : 'textSecondary'} style={{ width: 44 }}>
        {label}
      </Text>
      <View style={{ flex: 1, height: 8, borderRadius: radii.pill, backgroundColor: colors.surface, overflow: 'hidden' }}>
        <View style={{ width: `${widthPercent}%`, height: '100%', borderRadius: radii.pill, backgroundColor: fillColor }} />
      </View>
      <Text
        variant="caption"
        color={highlighted ? 'textPrimary' : 'textSecondary'}
        style={{ minWidth: 78, textAlign: 'right', fontWeight: highlighted ? '600' : '400', fontVariant: ['tabular-nums'] }}
      >
        {formatDaysAgo(t, language, days)}
      </Text>
    </View>
  );
}
