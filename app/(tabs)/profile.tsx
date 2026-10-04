import * as Application from 'expo-application';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, View, type AlertButton } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { BottomAction } from '@/components/ui/BottomAction';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { DateField } from '@/components/ui/DateField';
import { Input } from '@/components/ui/Input';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Metric } from '@/components/ui/Metric';
import { NumericControl } from '@/components/ui/NumericControl';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useEquipmentSelection } from '@/features/profile/hooks/useEquipmentSelection';
import { useProfileAvatar } from '@/features/profile/hooks/useProfileAvatar';
import { useProfileEditor } from '@/features/profile/hooks/useProfileEditor';
import { useProfileStats } from '@/features/profile/hooks/useProfileStats';
import { useWorkoutModeSetting } from '@/features/profile/hooks/useWorkoutModeSetting';
import type { WorkoutMode } from '@/features/profile/types';
import { MAX_HEIGHT_CM, MAX_WEIGHT_KG } from '@/features/profile/validation';
import { setAppLanguage, type SupportedLanguage } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';
import { calculateAge } from '@/utils/date';

const MIN_BIRTH_DATE = new Date(new Date().getFullYear() - 100, 0, 1);
const MIN_HEIGHT_CM = 120;
const MIN_WEIGHT_KG = 30;
const HEIGHT_STEP = 1;
const WEIGHT_STEP = 0.5;
const DEFAULT_HEIGHT_CM = 175;
const DEFAULT_WEIGHT_KG = 75;

// Push/Pull/Legs rotation vs. one whole-body session per workout — see
// src/features/workout/rotation.ts. Labels are translated at render time
// (unlike LANGUAGE_OPTIONS' endonyms below, which are deliberately not).
// `as const` so each labelKey stays a literal type — react-i18next types
// t() against the known key union, which a widened `string` wouldn't satisfy.
const WORKOUT_MODE_OPTIONS = [
  { value: 'rotation', labelKey: 'profile:workoutMode.rotation' },
  { value: 'full_body', labelKey: 'profile:workoutMode.fullBody' },
] as const satisfies readonly { value: WorkoutMode; labelKey: string }[];

// Language names are shown in their own language (endonym), not translated —
// that's how a reader who doesn't yet understand the active language can
// still find their way to the one they do.
const LANGUAGE_OPTIONS: { value: SupportedLanguage; label: string }[] = [
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
];

export default function ProfileScreen() {
  const { t, i18n } = useTranslation(['common', 'profile', 'enums']);
  const router = useRouter();
  const { user, isLoading, refetch } = useCurrentUser();
  const editor = useProfileEditor(user, refetch);
  const avatar = useProfileAvatar(user, refetch);
  const { totalWorkouts } = useProfileStats(user?.id);
  const equipment = useEquipmentSelection(user?.id);
  const workoutMode = useWorkoutModeSetting(user, refetch);
  const fitnessLevelOptions = useFitnessLevelOptions();
  const goalOptions = useGoalOptions();
  const genderOptions = useGenderOptions();

  function chooseAvatarAction() {
    const buttons: AlertButton[] = [
      { text: t('common:cancel'), style: 'cancel' },
      { text: t('profile:changePhoto'), onPress: avatar.pickAvatar },
    ];
    if (user?.avatarPath) {
      buttons.push({
        text: t('profile:removePhoto'),
        style: 'destructive' as const,
        onPress: avatar.removeAvatar,
      });
    }
    Alert.alert(t('profile:changePhotoTitle'), undefined, buttons);
  }

  if (isLoading) {
    return (
      <Screen variant="tab">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text color="textSecondary">{t('common:loading')}</Text>
        </View>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen variant="tab">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text color="textSecondary">{t('profile:noProfile')}</Text>
        </View>
      </Screen>
    );
  }

  if (editor.isEditing) {
    return (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <Screen variant="pushed" scroll contentContainerStyle={{ paddingBottom: spacing.xxxl + 96 }}>
            <AppBar title={t('profile:editProfile')} back onBack={editor.cancelEditing} />

            <SectionHeader label={t('profile:sectionPersonal')} />
            <Input
              label={t('common:firstName')}
              value={editor.firstName}
              onChangeText={editor.setFirstName}
              error={editor.fieldErrors.firstName}
            />
            <DateField
              label={t('common:birthDate')}
              value={editor.birthDate}
              onChange={editor.setBirthDate}
              error={editor.fieldErrors.birthDate}
              maximumDate={new Date()}
              minimumDate={MIN_BIRTH_DATE}
              formatValue={(date) => date.toLocaleDateString(i18n.language)}
            />

            <View style={{ marginTop: spacing.md }}>
              <SectionHeader label={t('profile:sectionBody')} />
            </View>
            <View style={{ marginBottom: spacing.lg }}>
              <NumericControl
                label={t('common:heightCm')}
                value={Number(editor.heightCm) || DEFAULT_HEIGHT_CM}
                min={MIN_HEIGHT_CM}
                max={MAX_HEIGHT_CM}
                step={HEIGHT_STEP}
                onChange={(n) => editor.setHeightCm(String(n))}
              />
              {editor.fieldErrors.heightCm && (
                <Text variant="caption" color="danger" style={{ marginTop: spacing.xs }}>
                  {editor.fieldErrors.heightCm}
                </Text>
              )}
            </View>
            <View style={{ marginBottom: spacing.lg }}>
              <NumericControl
                label={t('common:weightKg')}
                value={Number(editor.weightKg) || DEFAULT_WEIGHT_KG}
                min={MIN_WEIGHT_KG}
                max={MAX_WEIGHT_KG}
                step={WEIGHT_STEP}
                onChange={(n) => editor.setWeightKg(String(n))}
              />
              {editor.fieldErrors.weightKg && (
                <Text variant="caption" color="danger" style={{ marginTop: spacing.xs }}>
                  {editor.fieldErrors.weightKg}
                </Text>
              )}
            </View>
            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
              {t('common:gender')}
            </Text>
            <SegmentedControl options={genderOptions} value={editor.gender} onChange={editor.setGender} />

            <View style={{ marginTop: spacing.xl }}>
              <SectionHeader label={t('profile:sectionTraining')} />
            </View>
            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
              {t('common:fitnessLevel')}
            </Text>
            <View style={{ marginBottom: spacing.lg }}>
              <SegmentedControl
                options={fitnessLevelOptions}
                value={editor.fitnessLevel}
                onChange={editor.setFitnessLevel}
              />
            </View>

            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
              {t('common:goal')}
            </Text>
            <SegmentedControl options={goalOptions} value={editor.goal} onChange={editor.setGoal} />

            {editor.saveError && (
              <Text color="danger" style={{ marginTop: spacing.xl }}>
                {editor.saveError}
              </Text>
            )}
          </Screen>

          <BottomAction>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Button
                  label={t('common:cancel')}
                  variant="secondary"
                  onPress={editor.cancelEditing}
                  disabled={editor.isSaving}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label={editor.isSaving ? t('common:saving') : t('common:save')}
                  onPress={editor.save}
                  disabled={editor.isSaving}
                />
              </View>
            </View>
          </BottomAction>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <Screen variant="tab" scroll contentContainerStyle={{ paddingBottom: spacing.screen }}>
      <AppBar title={t('profile:title')} titleVariant="pageTitle" />

      <View style={{ alignItems: 'center', marginTop: spacing.sm, marginBottom: spacing.xl }}>
        <Pressable
          onPress={chooseAvatarAction}
          disabled={avatar.isUpdating}
          accessibilityRole="button"
          accessibilityLabel={t('profile:changePhotoTitle')}
        >
          <View
            style={{
              width: 80,
              height: 80,
              borderRadius: radii.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.primary,
              overflow: 'hidden',
              opacity: avatar.isUpdating ? 0.5 : 1,
            }}
          >
            {user.avatarPath ? (
              <Image source={{ uri: user.avatarPath }} style={{ width: 80, height: 80 }} contentFit="cover" />
            ) : (
              <Text variant="title" color="onPrimary">
                {user.firstName.charAt(0).toUpperCase()}
              </Text>
            )}
          </View>
        </Pressable>
        {avatar.avatarError && (
          <Text variant="caption" color="danger" style={{ marginTop: spacing.sm }}>
            {avatar.avatarError}
          </Text>
        )}
        <Text variant="title" style={{ marginTop: spacing.md }}>
          {user.firstName}
        </Text>
        <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs }}>
          {t(`enums:fitnessLevel.${user.fitnessLevel}`)} · {t(`enums:goal.${user.goal}`)}
        </Text>
      </View>

      <Metric variant="hero" value={totalWorkouts} label={t('profile:workoutsDone')} />

      {/* Progress entry point (HANDOFF.md Profile hierarchy #3) — deliberately
          more prominent than the plain Training/Body rows below, since it's
          earned product value rather than static settings. */}
      <View style={{ marginTop: spacing.xl }}>
        <TrendsEntryCard
          title={t('profile:trends.title')}
          subtitle={t('profile:trends.hint')}
          onPress={() => router.push('/profile/trends')}
        />
      </View>

      <View style={{ marginTop: spacing.xl }}>
        <SectionHeader label={t('profile:sectionTraining')} />
        <ListGroup>
          {/* Same label-above-control layout as the language setting below,
              since there's no Switch primitive in the design system and a
              two-option SegmentedControl reads the same way. First row of
              the section because every other setting here (goal, level,
              equipment) feeds the plan this picks. */}
          <View style={{ paddingHorizontal: spacing.md + 2, paddingVertical: spacing.md }}>
            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
              {t('profile:workoutMode.label')}
            </Text>
            <SegmentedControl
              options={WORKOUT_MODE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
              value={workoutMode.mode}
              onChange={workoutMode.setMode}
            />
            <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.sm }}>
              {t(`profile:workoutMode.hint.${workoutMode.mode}`)}
            </Text>
          </View>
          <ListRow
            title={<Text color="textSecondary">{t('common:goal')}</Text>}
            trailing={<Text variant="bodyStrong">{t(`enums:goal.${user.goal}`)}</Text>}
          />
          <ListRow
            title={<Text color="textSecondary">{t('common:fitnessLevel')}</Text>}
            trailing={<Text variant="bodyStrong">{t(`enums:fitnessLevel.${user.fitnessLevel}`)}</Text>}
          />
          <ListRow
            title={<Text color="textSecondary">{t('profile:equipment')}</Text>}
            trailing={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                {!equipment.isLoading && (
                  <Text variant="bodyStrong">
                    {equipment.selected.size}/{equipment.options.length}
                  </Text>
                )}
                <ChevronIcon size={18} color={colors.textTertiary} />
              </View>
            }
            onPress={() => router.push('/profile/equipment')}
          />
        </ListGroup>
      </View>

      <View style={{ marginTop: spacing.xl }}>
        <SectionHeader label={t('profile:sectionBody')} />
        <ListGroup>
          <ListRow
            title={<Text color="textSecondary">{t('common:heightCm')}</Text>}
            trailing={
              <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                {user.heightCm}
              </Text>
            }
          />
          <ListRow
            title={<Text color="textSecondary">{t('common:weightKg')}</Text>}
            trailing={
              <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                {user.weightKg}
              </Text>
            }
          />
          <ListRow
            title={<Text color="textSecondary">{t('common:age')}</Text>}
            trailing={
              <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                {calculateAge(user.birthDate)}
              </Text>
            }
          />
          <ListRow
            title={<Text color="textSecondary">{t('common:gender')}</Text>}
            trailing={<Text variant="bodyStrong">{t(`enums:gender.${user.gender}`)}</Text>}
          />
        </ListGroup>
      </View>

      <View style={{ marginTop: spacing.xl }}>
        <SectionHeader label={t('profile:sectionSettings')} />
        <ListGroup>
          <View style={{ paddingHorizontal: spacing.md + 2, paddingVertical: spacing.md }}>
            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
              {t('profile:language')}
            </Text>
            <SegmentedControl
              options={LANGUAGE_OPTIONS}
              value={i18n.language as SupportedLanguage}
              onChange={setAppLanguage}
            />
          </View>
          <ListRow
            title={t('profile:editProfile')}
            trailing={<ChevronIcon size={18} color={colors.textTertiary} />}
            onPress={editor.startEditing}
          />
        </ListGroup>
      </View>

      {Application.nativeApplicationVersion && Application.nativeBuildVersion && (
        <Pressable
          onPress={() => router.push('/profile/about')}
          style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: spacing.screen }}
        >
          <Text variant="caption" color="textTertiary" style={{ textAlign: 'center' }}>
            {t('profile:version', {
              version: Application.nativeApplicationVersion,
              build: Application.nativeBuildVersion,
            })}
          </Text>
        </Pressable>
      )}
    </Screen>
  );
}

type TrendsEntryCardProps = {
  title: string;
  subtitle: string;
  onPress: () => void;
};

// A bordered Card (not a ListGroup row) so the Trends entry point visually
// outranks the plain settings rows below it — see the "progress entry
// points" comment above its usage.
function TrendsEntryCard({ title, subtitle, onPress }: TrendsEntryCardProps) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      style={pressed ? { opacity: 0.7 } : undefined}
    >
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            <Text variant="bodyStrong">{title}</Text>
            <Text variant="caption" color="textSecondary" style={{ marginTop: 4 }}>
              {subtitle}
            </Text>
          </View>
          <ChevronIcon size={18} color={colors.textTertiary} />
        </View>
      </Card>
    </Pressable>
  );
}
