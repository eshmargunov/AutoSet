import type BottomSheet from '@gorhom/bottom-sheet';
import { forwardRef, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { ArrowRightIcon } from '@/components/ui/ArrowRightIcon';
import { ArrowUpIcon } from '@/components/ui/ArrowUpIcon';
import { Button } from '@/components/ui/Button';
import { ClockIcon } from '@/components/ui/ClockIcon';
import { InfoIcon } from '@/components/ui/InfoIcon';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { tCount } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

import type { WhyExplainerExample } from '../api';
import type { WhyExplainerState } from '../hooks/useWhyExplainer';
import { MUSCLE_GROUP_ROTATION, type RotationKey, type SessionPlanKey } from '../rotation';
import { FULL_BODY_SESSION_EXERCISES } from '../scoring';
import type { RestDaysByRotationKey } from '../rotationExplanation';

type TFunc = ReturnType<typeof useTranslation>['t'];

type RotationProps = {
  // The plan behind the next session: a rotation entry, or the full-body
  // plan — which has no cycle to diagram, so page 1 branches on it below.
  nextKey: SessionPlanKey;
  lastKey: RotationKey | null;
  restDaysByKey: RestDaysByRotationKey;
};

type Props = {
  rotation: RotationProps;
  example: WhyExplainerState;
  language: string;
  // Fires whenever the sheet transitions to open — kicks off the (lazy,
  // fetch-once) load behind pages 2-3's example-anchor card. See
  // useWhyExplainer's doc comment for why this isn't loaded eagerly.
  onOpen: () => void;
  // The last page's primary button closes the sheet — same convention as
  // ExerciseFilterSheet's onApply: the sheet doesn't hold or close its own
  // ref, the screen that owns the ref does.
  onDone: () => void;
};

const PAGE_COUNT = 3;

// One entry point ("?" mark, see HomeStateHero), one sheet, three swipeable
// pages (design_handoff_algo_why_rotation, "один лист, три страницы"):
// today's rotation (concrete), how exercises get picked (principle +
// example), where the suggested weight comes from (principle + example).
// Pages 2-3 share one example exercise so the whole sheet reads as a single
// connected case, not three unrelated illustrations.
export const WhyExplainerSheet = forwardRef<BottomSheet, Props>(function WhyExplainerSheet(
  { rotation, example, language, onOpen, onDone },
  ref,
) {
  const { t } = useTranslation(['home', 'workout', 'muscleGroups', 'equipment', 'common', 'exercises']);
  const [page, setPage] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  // Tracks whether the sheet was already open as of the last onChange, so
  // the page-1 reset below only fires on an actual closed→open transition —
  // not on every onChange(0) while already sitting open. @gorhom/bottom-sheet
  // re-fires onChange at the same index when the sheet's content re-measures
  // (e.g. the example card's height changing once its data finishes
  // loading), and without this guard that re-fire was yanking the user back
  // to page 1 mid-swipe, making page navigation feel like it never left
  // page 1 at all.
  const wasOpenRef = useRef(false);

  function goToPage(next: number) {
    const clamped = Math.max(0, Math.min(PAGE_COUNT - 1, next));
    setPage(clamped);
    scrollRef.current?.scrollTo({ x: clamped * pageWidth, animated: true });
  }

  // Always reopens on page 1 (README: "Открывает лист на странице 1") rather
  // than resuming wherever a previous visit left off.
  function handleSheetChange(index: number) {
    const isOpen = index === 0;
    if (isOpen && !wasOpenRef.current) {
      onOpen();
      setPage(0);
      scrollRef.current?.scrollTo({ x: 0, animated: false });
    }
    wasOpenRef.current = isOpen;
  }

  function handleMomentumEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!pageWidth) return;
    setPage(Math.round(e.nativeEvent.contentOffset.x / pageWidth));
  }

  function handlePagerLayout(e: LayoutChangeEvent) {
    setPageWidth(e.nativeEvent.layout.width);
  }

  return (
    <Sheet ref={ref} snapPoints={['92%']} onChange={handleSheetChange}>
      <DotsRow page={page} onSelect={goToPage} />

      {/* No nested *vertical* ScrollView per page here, deliberately —
          @gorhom/bottom-sheet's pan-to-dismiss gesture is only negotiated
          against its own BottomSheetScrollView/BottomSheetFlatList, not a
          plain react-native ScrollView; nesting one inside this
          (non-scrollable) BottomSheetView content would fight the sheet's
          own vertical drag instead of composing with it. The *horizontal*
          pager below is safe as a plain ScrollView since it's an orthogonal
          axis the sheet's gesture doesn't claim. The 92% snap point is tall
          enough that each page's content fits without its own scroll in
          practice. */}
      <View style={{ flex: 1 }} onLayout={handlePagerLayout}>
        {pageWidth > 0 && (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleMomentumEnd}
          >
            <View style={{ width: pageWidth }}>
              <Page1ThisWorkout rotation={rotation} language={language} t={t} />
            </View>
            <View style={{ width: pageWidth }}>
              <Page2HowExercises nextKey={rotation.nextKey} example={example} t={t} />
            </View>
            <View style={{ width: pageWidth }}>
              <Page3WhereWeight example={example} language={language} t={t} />
            </View>
          </ScrollView>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Button label={t('home:why.nav.back')} variant="secondary" onPress={() => goToPage(page - 1)} disabled={page === 0} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={page === PAGE_COUNT - 1 ? t('home:why.nav.done') : t('home:why.nav.next')}
            onPress={() => (page === PAGE_COUNT - 1 ? onDone() : goToPage(page + 1))}
          />
        </View>
      </View>
    </Sheet>
  );
});

function DotsRow({ page, onSelect }: { page: number; onSelect: (index: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.xs, justifyContent: 'center', marginBottom: spacing.sm }}>
      {Array.from({ length: PAGE_COUNT }, (_, index) => (
        <Pressable key={index} onPress={() => onSelect(index)} hitSlop={8} accessibilityRole="button">
          <View
            style={{
              width: index === page ? 20 : 7,
              height: 7,
              borderRadius: radii.pill,
              backgroundColor: index === page ? colors.primary : colors.textDisabled,
            }}
          />
        </Pressable>
      ))}
    </View>
  );
}

function Footnote({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginTop: spacing.lg }}>
      <View style={{ marginTop: 2 }}>{icon}</View>
      <Text variant="caption" color="textTertiary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

function LoadingCard({ height }: { height: number }) {
  return (
    <View
      style={{ marginTop: spacing.md, height, borderRadius: radii.control, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderSubtle }}
    />
  );
}

// ---------------------------------------------------------------------------
// Page 1 — this workout (concrete)
// ---------------------------------------------------------------------------

function Page1ThisWorkout({ rotation, language, t }: { rotation: RotationProps; language: string; t: TFunc }) {
  const { nextKey, lastKey, restDaysByKey } = rotation;

  // Full-body mode has nothing to explain about *which* day came up: every
  // session is the same plan. Both of this page's rotation-specific blocks
  // (the prev → current → next cycle chips and the per-day rest list) would
  // be actively misleading — the rest list is keyed by rotation entry, and
  // full-body sessions are deliberately excluded from it — so this says what
  // the plan actually is instead of dressing it up as a cycle of one.
  if (nextKey === 'full_body') {
    return (
      <View style={{ paddingBottom: spacing.md }}>
        <Text variant="sectionTitle">{t('home:why.page1.fullBodyTitle')}</Text>
        <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs, marginBottom: spacing.md }}>
          {t('home:why.page1.fullBodyLead', { n: FULL_BODY_SESSION_EXERCISES })}
        </Text>
        <Footnote icon={<ClockIcon size={13} color={colors.textTertiary} />} text={t('home:why.page1.fullBodyFootnote')} />
      </View>
    );
  }

  const nextIndex = MUSCLE_GROUP_ROTATION.findIndex((entry) => entry.key === nextKey);
  const afterNextKey = MUSCLE_GROUP_ROTATION[(nextIndex + 1) % MUSCLE_GROUP_ROTATION.length].key;
  const cycleLabel = MUSCLE_GROUP_ROTATION.map((entry) => t(`workout:rotationLabel.${entry.key}`)).join(' → ');
  const nextLabel = t(`workout:rotationLabel.${nextKey}`);

  return (
    <View style={{ paddingBottom: spacing.md }}>
      <Text variant="sectionTitle">{t('home:why.page1.title', { rotation: nextLabel })}</Text>
      <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs, marginBottom: spacing.md }}>
        {lastKey
          ? t('home:why.page1.leadWithLast', { cycle: cycleLabel, last: t(`workout:rotationLabel.${lastKey}`), next: nextLabel })
          : t('home:why.page1.leadFirst', { cycle: cycleLabel, next: nextLabel })}
      </Text>

      <CycleRow lastKey={lastKey} nextKey={nextKey} afterNextKey={afterNextKey} t={t} />

      <Text
        variant="sectionLabel"
        color="textTertiary"
        style={{ textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.sm }}
      >
        {t('home:why.page1.restHeader')}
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

      <Footnote icon={<ClockIcon size={13} color={colors.textTertiary} />} text={t('home:why.page1.footnote')} />
    </View>
  );
}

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
          <ArrowRightIcon size={14} color={colors.textTertiary} />
        </>
      )}
      <CycleChip label={t(`workout:rotationLabel.${nextKey}`)} tone="current" />
      <ArrowRightIcon size={14} color={colors.textTertiary} />
      <CycleChip label={t(`workout:rotationLabel.${afterNextKey}`)} tone="tertiary" />
    </View>
  );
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

const REST_BAR_CAP_DAYS = 10;
const REST_BAR_MIN_PERCENT = 10;

function restBarWidthPercent(days: number | null): number {
  if (days === null) return 100;
  return Math.min(100, Math.max(REST_BAR_MIN_PERCENT, Math.round((days / REST_BAR_CAP_DAYS) * 100)));
}

function formatDaysAgo(t: TFunc, language: string, days: number | null): string {
  if (days === null) return t('home:why.page1.notTrainedYet');
  if (days === 0) return t('home:why.page1.today');
  if (days === 1) return t('home:why.page1.yesterday');
  return tCount(t, language, 'home:why.page1.daysAgo', days);
}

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

// ---------------------------------------------------------------------------
// Page 2 — how exercises are chosen (principle + example anchor)
// ---------------------------------------------------------------------------

// Decorative-only accent dots (README: "единственное место с цветом... не
// семантические") — deliberately raw hex, not theme tokens, since these
// don't map to any semantic color role in tokens.ts.
const FACTOR_COLORS = { goal: '#7FB3FF', equipment: '#8FD9A8', recovery: '#F2C97D', preferences: '#C6A6F0' } as const;

function Page2HowExercises({ nextKey, example, t }: { nextKey: SessionPlanKey; example: WhyExplainerState; t: TFunc }) {
  const nextLabel = t(`workout:rotationLabel.${nextKey}`);

  return (
    <View style={{ paddingBottom: spacing.md }}>
      <Text variant="sectionTitle">{t('home:why.page2.title')}</Text>
      <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs, marginBottom: spacing.sm }}>
        {t('home:why.page2.lead')}
      </Text>

      <FactorRow color={FACTOR_COLORS.goal} name={t('home:why.page2.factors.goal.name')} desc={t('home:why.page2.factors.goal.desc')} first />
      <FactorRow
        color={FACTOR_COLORS.equipment}
        name={t('home:why.page2.factors.equipment.name')}
        desc={t('home:why.page2.factors.equipment.desc')}
      />
      <FactorRow
        color={FACTOR_COLORS.recovery}
        name={t('home:why.page2.factors.recovery.name')}
        desc={t('home:why.page2.factors.recovery.desc')}
      />
      <FactorRow
        color={FACTOR_COLORS.preferences}
        name={t('home:why.page2.factors.preferences.name')}
        desc={t('home:why.page2.factors.preferences.desc')}
      />

      {example.status === 'ready' ? (
        <ExampleExerciseCard rotationLabel={nextLabel} example={example.example} t={t} />
      ) : example.status === 'unavailable' ? (
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.md }}>
          {t('home:why.page2.unavailable')}
        </Text>
      ) : (
        <LoadingCard height={92} />
      )}

      <Footnote icon={<InfoIcon size={13} color={colors.textTertiary} />} text={t('home:why.page2.footnote')} />
    </View>
  );
}

function FactorRow({ color, name, desc, first = false }: { color: string; name: string; desc: string; first?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: spacing.sm + 2,
        alignItems: 'flex-start',
        paddingVertical: spacing.sm + 1,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.borderSubtle,
      }}
    >
      <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: color, marginTop: 4 }} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{name}</Text>
        <Text variant="caption" color="textTertiary" style={{ marginTop: 2 }}>
          {desc}
        </Text>
      </View>
    </View>
  );
}

function ExampleExerciseCard({ rotationLabel, example, t }: { rotationLabel: string; example: WhyExplainerExample; t: TFunc }) {
  const name = t(`exercises:${example.exerciseId}`, { defaultValue: example.exerciseName });
  const groupLabel = t(`muscleGroups:${example.groupName}`, { defaultValue: example.groupName });
  const mechanicTag =
    example.mechanic === 'compound'
      ? t('home:why.page2.compoundTag')
      : example.mechanic === 'isolation'
        ? t('home:why.page2.isolationTag')
        : null;
  const equipmentTag = example.equipment
    ? t('home:why.page2.hasEquipmentTag', { equipment: t(`equipment:${example.equipment}`, { defaultValue: example.equipment }) })
    : t('home:why.page2.noEquipmentTag');

  return (
    <View
      style={{
        marginTop: spacing.md,
        padding: spacing.md - 1,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radii.control,
      }}
    >
      <Text variant="sectionLabel" color="textTertiary" style={{ textTransform: 'uppercase', marginBottom: spacing.xs + 3 }}>
        {t('home:why.page2.exampleEyebrow', { rotation: rotationLabel })}
      </Text>
      <Text variant="bodyStrong">{name}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs + 3 }}>
        <ExampleTag label={`${groupLabel} · ${t('home:why.page2.goalTag')}`} />
        {mechanicTag && <ExampleTag label={mechanicTag} />}
        <ExampleTag label={equipmentTag} />
      </View>
    </View>
  );
}

function ExampleTag({ label }: { label: string }) {
  return (
    <View
      style={{
        backgroundColor: colors.surfaceInteractive,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radii.pill,
        paddingHorizontal: spacing.sm,
        paddingVertical: 3,
      }}
    >
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Page 3 — where the weight comes from (principle + example anchor)
// ---------------------------------------------------------------------------

function Page3WhereWeight({ example, language, t }: { example: WhyExplainerState; language: string; t: TFunc }) {
  return (
    <View style={{ paddingBottom: spacing.md }}>
      <Text variant="sectionTitle">{t('home:why.page3.title')}</Text>
      <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs, marginBottom: spacing.sm }}>
        {t('home:why.page3.lead')}
      </Text>

      <PrincipleCard tag={t('home:why.page3.firstTimeTag')} tone="neutral" body={t('home:why.page3.firstTimeBody')} />
      <PrincipleCard tag={t('home:why.page3.nextTimeTag')} tone="current" body={t('home:why.page3.nextTimeBody')} />

      {example.status === 'ready' ? (
        <WeightExampleCard example={example.example} language={language} t={t} />
      ) : example.status === 'unavailable' ? (
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.sm }}>
          {t('home:why.page3.unavailable')}
        </Text>
      ) : (
        <LoadingCard height={104} />
      )}

      <Footnote icon={<ArrowUpIcon size={13} color={colors.textTertiary} />} text={t('home:why.page3.footnote')} />
    </View>
  );
}

function PrincipleCard({ tag, tone, body }: { tag: string; tone: 'neutral' | 'current'; body: string }) {
  return (
    <View
      style={{
        marginTop: spacing.sm,
        padding: spacing.sm + 2,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.borderSubtle,
        borderRadius: radii.control,
      }}
    >
      <View
        style={{
          alignSelf: 'flex-start',
          backgroundColor: tone === 'current' ? colors.primary : colors.surfaceInteractive,
          borderRadius: radii.pill,
          paddingHorizontal: spacing.sm,
          paddingVertical: 3,
          marginBottom: spacing.xs + 1,
        }}
      >
        <Text variant="caption" style={{ color: tone === 'current' ? colors.onPrimary : colors.textSecondary, fontWeight: '700' }}>
          {tag}
        </Text>
      </View>
      <Text variant="caption" color="textSecondary">
        {body}
      </Text>
    </View>
  );
}

function WeightExampleCard({ example, language, t }: { example: WhyExplainerExample; language: string; t: TFunc }) {
  const name = t(`exercises:${example.exerciseId}`, { defaultValue: example.exerciseName });
  const { weight } = example;

  return (
    <View
      style={{
        marginTop: spacing.sm + 2,
        padding: spacing.md - 1,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radii.control,
      }}
    >
      <View
        style={{
          alignSelf: 'flex-start',
          backgroundColor: colors.surfaceInteractive,
          borderRadius: radii.pill,
          paddingHorizontal: spacing.sm,
          paddingVertical: 3,
        }}
      >
        <Text variant="caption" style={{ color: FACTOR_COLORS.equipment, fontWeight: '700' }}>
          {t('home:why.page3.exampleTag', { exercise: name })}
        </Text>
      </View>

      {weight.isFirstTime ? (
        <View style={{ alignItems: 'center', marginTop: spacing.sm + 2 }}>
          <WeightColumn label={t('home:why.page3.firstTimeLabel')} kg={weight.todayKg} reps={weight.todayReps} language={language} t={t} emphasized />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg, marginTop: spacing.sm + 2 }}>
          <WeightColumn label={t('home:why.page3.lastTime')} kg={weight.lastKg} reps={weight.lastReps} language={language} t={t} />
          <ArrowRightIcon size={20} color={colors.textTertiary} />
          <WeightColumn label={t('home:why.page3.todayTime')} kg={weight.todayKg} reps={weight.todayReps} language={language} t={t} emphasized />
        </View>
      )}
    </View>
  );
}

type WeightColumnProps = {
  label: string;
  kg: number | null;
  reps: number;
  language: string;
  t: TFunc;
  emphasized?: boolean;
};

function WeightColumn({ label, kg, reps, language, t, emphasized = false }: WeightColumnProps) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text variant="micro" color="textTertiary" style={{ marginBottom: 2 }}>
        {label}
      </Text>
      <Text variant="title" color={emphasized ? 'textPrimary' : 'textSecondary'} style={{ fontVariant: ['tabular-nums'] }}>
        {kg !== null ? `${kg.toLocaleString(language)} ${t('common:kg')}` : '—'}
      </Text>
      <Text variant="micro" color="textTertiary" style={{ fontVariant: ['tabular-nums'] }}>
        × {reps}
      </Text>
    </View>
  );
}
