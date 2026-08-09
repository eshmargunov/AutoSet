import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type AlertButton } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BarbellIcon } from '@/components/ui/BarbellIcon';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { DateField } from '@/components/ui/DateField';
import { Input } from '@/components/ui/Input';
import { NumericStepper } from '@/components/ui/NumericStepper';
import { Pill } from '@/components/ui/Pill';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useEquipmentSelection } from '@/features/profile/hooks/useEquipmentSelection';
import { useProfileAvatar } from '@/features/profile/hooks/useProfileAvatar';
import { useProfileDeletion } from '@/features/profile/hooks/useProfileDeletion';
import { useProfileEditor } from '@/features/profile/hooks/useProfileEditor';
import { useProfileStats } from '@/features/profile/hooks/useProfileStats';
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
  const deletion = useProfileDeletion(user?.id, user?.avatarPath);
  const equipment = useEquipmentSelection(user?.id);
  const fitnessLevelOptions = useFitnessLevelOptions();
  const goalOptions = useGoalOptions();
  const genderOptions = useGenderOptions();

  function confirmDelete() {
    Alert.alert(t('profile:deleteConfirmTitle'), t('profile:deleteConfirmMessage'), [
      { text: t('common:cancel'), style: 'cancel' },
      { text: t('profile:deleteConfirmConfirm'), style: 'destructive', onPress: deletion.deleteProfile },
    ]);
  }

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
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <StatusBar style="light" />
        <Text color="textSecondary">{t('common:loading')}</Text>
      </View>
    );
  }

  if (!user) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.background,
          padding: spacing.lg,
        }}
      >
        <StatusBar style="light" />
        <Text color="textSecondary">{t('profile:noProfile')}</Text>
      </View>
    );
  }

  if (editor.isEditing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style="light" />
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xl }}
          >
            <Text variant="display" style={{ marginBottom: spacing.xl }}>
              {t('profile:editProfile')}
            </Text>

            <View style={{ marginBottom: spacing.xl }}>
              <SectionLabel text={t('profile:sectionPersonal')} />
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
            </View>

            <View style={{ marginBottom: spacing.xl }}>
              <SectionLabel text={t('profile:sectionBody')} />
              <View style={{ marginBottom: spacing.lg }}>
                <NumericStepper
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
                <NumericStepper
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
            </View>

            <View>
              <SectionLabel text={t('profile:sectionTraining')} />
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
            </View>

            {editor.saveError && (
              <Text color="danger" style={{ marginTop: spacing.xl }}>
                {editor.saveError}
              </Text>
            )}
          </ScrollView>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              padding: spacing.lg,
              borderTopWidth: 1,
              borderTopColor: colors.surfaceRaised,
              backgroundColor: colors.background,
            }}
          >
            <Button
              label={t('common:cancel')}
              variant="ghost"
              fullWidth={false}
              onPress={editor.cancelEditing}
              disabled={editor.isSaving}
            />
            <View style={{ flex: 1 }}>
              <Button
                label={editor.isSaving ? t('common:saving') : t('common:save')}
                onPress={editor.save}
                disabled={editor.isSaving}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    );
  }

  // Gender is the only remaining plain attribute — fitness level and goal
  // moved up to the identity pills under the name (see below), so they're no
  // longer duplicated here.
  const detailRows: { label: string; value: string }[] = [
    { label: t('common:gender'), value: t(`enums:gender.${user.gender}`) },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <View style={{ alignItems: 'center', marginBottom: spacing.xl }}>
          <Pressable onPress={chooseAvatarAction} disabled={avatar.isUpdating}>
            <View
              style={{
                width: 80,
                height: 80,
                borderRadius: radii.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.primary,
                marginBottom: spacing.md,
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
            <Text variant="caption" color="danger" style={{ marginBottom: spacing.sm }}>
              {avatar.avatarError}
            </Text>
          )}
          <Text variant="title">{user.firstName}</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
            <Pill tone="primary" label={t(`enums:fitnessLevel.${user.fitnessLevel}`)} />
            <Pill tone="neutral" label={t(`enums:goal.${user.goal}`)} />
          </View>
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 14,
            padding: spacing.md,
            marginBottom: spacing.sm,
          }}
        >
          <View>
            <Text variant="numeric" style={{ fontSize: 40, lineHeight: 44 }}>
              {totalWorkouts}
            </Text>
            <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
              {t('profile:workoutsDone')}
            </Text>
          </View>
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: radii.card,
              backgroundColor: colors.primaryMuted,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BarbellIcon size={24} color={colors.primary} />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }}>
          <BioCell label={t('common:heightCm')} value={user.heightCm} />
          <BioCell label={t('common:weightKg')} value={user.weightKg} />
          <BioCell label={t('common:age')} value={calculateAge(user.birthDate)} />
        </View>

        <Card padded={false} style={{ marginBottom: spacing.xl }}>
          {detailRows.map((row) => (
            <View
              key={row.label}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.md,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
              }}
            >
              <Text color="textSecondary">{row.label}</Text>
              <Text style={{ fontWeight: '600' }}>{row.value}</Text>
            </View>
          ))}

          <Pressable onPress={() => router.push('/profile/equipment')}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.md,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
              }}
            >
              <Text color="textSecondary">{t('profile:equipment')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                {!equipment.isLoading && (
                  <Text style={{ fontWeight: '600' }}>
                    {equipment.selected.size}/{equipment.options.length}
                  </Text>
                )}
                <ChevronIcon color={colors.textTertiary} />
              </View>
            </View>
          </Pressable>

          <Pressable onPress={() => router.push('/profile/trends')}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.md,
              }}
            >
              <Text color="textSecondary">{t('profile:trends.title')}</Text>
              <ChevronIcon color={colors.textTertiary} />
            </View>
          </Pressable>
        </Card>

        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
          {t('profile:language')}
        </Text>
        <View style={{ marginBottom: spacing.xl }}>
          <SegmentedControl
            options={LANGUAGE_OPTIONS}
            value={i18n.language as SupportedLanguage}
            onChange={setAppLanguage}
          />
        </View>

        <View style={{ marginBottom: spacing.sm }}>
          <Button label={t('profile:editProfile')} onPress={editor.startEditing} />
        </View>

        {deletion.deleteError && (
          <Text color="danger" style={{ marginBottom: spacing.lg }}>
            {deletion.deleteError}
          </Text>
        )}

        <Pressable
          onPress={confirmDelete}
          disabled={deletion.isDeleting}
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            marginTop: spacing.md,
            opacity: deletion.isDeleting ? 0.5 : 1,
          }}
        >
          <Text variant="caption" style={{ color: colors.danger }}>
            {deletion.isDeleting ? t('common:saving') : t('profile:deleteProfile')}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

// Uppercase group heading for the edit form's Personal/Body/Training
// sections — see the design audit's rationale: 9 controls in a row felt like
// a wall, and this grouping mirrors the view screen's own structure.
function SectionLabel({ text }: { text: string }) {
  return (
    <Text
      variant="caption"
      color="textTertiary"
      style={{ textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600', marginBottom: spacing.sm }}
    >
      {text}
    </Text>
  );
}

// Quiet secondary readout for the static bio fields (height/weight/age) — a
// notch dimmer than the "Workouts" hero card above, so it reads as reference
// data rather than competing with the one earned/motivating metric.
function BioCell({ label, value }: { label: string; value: number }) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: colors.surfaceRaised,
        backgroundColor: colors.background,
        paddingVertical: spacing.sm,
      }}
    >
      <Text
        style={{
          fontSize: 20,
          lineHeight: 24,
          fontWeight: '600',
          color: colors.textSecondary,
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Text>
      <Text variant="caption" color="textTertiary" style={{ marginTop: 2 }}>
        {label}
      </Text>
    </View>
  );
}
