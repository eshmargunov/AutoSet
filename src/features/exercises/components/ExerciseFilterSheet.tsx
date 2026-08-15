import type BottomSheet from '@gorhom/bottom-sheet';
import { forwardRef, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { tCount } from '@/i18n';
import { spacing } from '@/theme/tokens';

import type { FilterSheetSelection } from '../hooks/useExerciseCatalog';
import { MUSCLE_CLUSTER_ORDER, type MuscleCluster } from '../muscleClusters';

type Props = {
  equipmentOptions: string[];
  categoryOptions: string[];
  muscleClusters: Set<MuscleCluster>;
  equipment: Set<string>;
  categories: Set<string>;
  onApply: (next: FilterSheetSelection) => void;
  previewCount: (draft: FilterSheetSelection) => Promise<number>;
};

export const ExerciseFilterSheet = forwardRef<BottomSheet, Props>(function ExerciseFilterSheet(
  { equipmentOptions, categoryOptions, muscleClusters, equipment, categories, onApply, previewCount },
  ref,
) {
  const { t, i18n } = useTranslation(['catalog', 'equipment', 'enums']);
  const [draftMuscles, setDraftMuscles] = useState(muscleClusters);
  const [draftEquipment, setDraftEquipment] = useState(equipment);
  const [draftCategories, setDraftCategories] = useState(categories);
  const [previewN, setPreviewN] = useState(0);

  // Recomputes the live "Показать N" count whenever the draft selection
  // changes, without touching the committed filters until Apply is pressed.
  useEffect(() => {
    let cancelled = false;
    previewCount({ muscleClusters: draftMuscles, equipment: draftEquipment, categories: draftCategories }).then(
      (n) => {
        if (!cancelled) setPreviewN(n);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [draftMuscles, draftEquipment, draftCategories, previewCount]);

  function resetDraftFromCommitted(): void {
    setDraftMuscles(muscleClusters);
    setDraftEquipment(equipment);
    setDraftCategories(categories);
  }

  function toggleInSet<T>(set: Set<T>, value: T): Set<T> {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  }

  function handleReset(): void {
    setDraftMuscles(new Set());
    setDraftEquipment(new Set());
    setDraftCategories(new Set());
  }

  function handleApply(): void {
    onApply({ muscleClusters: draftMuscles, equipment: draftEquipment, categories: draftCategories });
  }

  return (
    <Sheet
      ref={ref}
      snapPoints={['75%']}
      scrollable
      onChange={(index) => {
        if (index === 0) resetDraftFromCommitted();
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: spacing.md,
        }}
      >
        <Text variant="title">{t('catalog:filters')}</Text>
        <Pressable onPress={handleReset} hitSlop={8}>
          <Text variant="caption" color="textTertiary">
            {t('catalog:filter_reset')}
          </Text>
        </Pressable>
      </View>

      <FilterSection label={t('catalog:section_muscles')}>
        {MUSCLE_CLUSTER_ORDER.map((cluster) => (
          <Chip
            key={cluster}
            label={t(`catalog:muscleClusters.${cluster}`)}
            selected={draftMuscles.has(cluster)}
            onPress={() => setDraftMuscles((current) => toggleInSet(current, cluster))}
          />
        ))}
      </FilterSection>

      <FilterSection label={t('catalog:section_equipment')}>
        {equipmentOptions.map((value) => (
          <Chip
            key={value}
            label={t(`equipment:${value}`, { defaultValue: value })}
            selected={draftEquipment.has(value)}
            onPress={() => setDraftEquipment((current) => toggleInSet(current, value))}
          />
        ))}
      </FilterSection>

      <FilterSection label={t('catalog:section_category')} last>
        {categoryOptions.map((value) => (
          <Chip
            key={value}
            label={t(`enums:category.${value}`, { defaultValue: value })}
            selected={draftCategories.has(value)}
            onPress={() => setDraftCategories((current) => toggleInSet(current, value))}
          />
        ))}
      </FilterSection>

      <View style={{ marginTop: spacing.lg }}>
        <Button label={tCount(t, i18n.language, 'catalog:filter_apply', previewN)} onPress={handleApply} />
      </View>
    </Sheet>
  );
});

type FilterSectionProps = {
  label: string;
  children: React.ReactNode;
  last?: boolean;
};

function FilterSection({ label, children, last = false }: FilterSectionProps) {
  return (
    <View style={{ marginBottom: last ? 0 : spacing.lg }}>
      <SectionHeader label={label} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>
    </View>
  );
}
