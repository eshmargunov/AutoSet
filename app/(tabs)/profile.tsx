import { Alert, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useProfileDeletion } from '@/features/profile/hooks/useProfileDeletion';
import { useProfileEditor } from '@/features/profile/hooks/useProfileEditor';
import { useProfileStats } from '@/features/profile/hooks/useProfileStats';
import { setAppLanguage, type SupportedLanguage } from '@/i18n';

// Language names are shown in their own language (endonym), not translated —
// that's how a reader who doesn't yet understand the active language can
// still find their way to the one they do.
const LANGUAGE_OPTIONS: { value: SupportedLanguage; label: string }[] = [
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
];

export default function ProfileScreen() {
  const { t, i18n } = useTranslation(['common', 'profile', 'enums']);
  const { user, isLoading, refetch } = useCurrentUser();
  const editor = useProfileEditor(user, refetch);
  const { totalWorkouts } = useProfileStats(user?.id);
  const deletion = useProfileDeletion(user?.id);
  const fitnessLevelOptions = useFitnessLevelOptions();
  const goalOptions = useGoalOptions();
  const genderOptions = useGenderOptions();

  function confirmDelete() {
    Alert.alert(t('profile:deleteConfirmTitle'), t('profile:deleteConfirmMessage'), [
      { text: t('common:cancel'), style: 'cancel' },
      { text: t('profile:deleteConfirmConfirm'), style: 'destructive', onPress: deletion.deleteProfile },
    ]);
  }

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-[#757575]">{t('common:loading')}</Text>
      </View>
    );
  }

  if (!user) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-5">
        <Text className="text-[#757575]">{t('profile:noProfile')}</Text>
      </View>
    );
  }

  if (editor.isEditing) {
    return (
      <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
        <Text className="mb-6 text-2xl font-bold">{t('profile:editProfile')}</Text>

        <Input
          label={t('common:firstName')}
          value={editor.firstName}
          onChangeText={editor.setFirstName}
          error={editor.fieldErrors.firstName}
        />
        <Input
          label={t('common:lastName')}
          value={editor.lastName}
          onChangeText={editor.setLastName}
          error={editor.fieldErrors.lastName}
        />
        <Input
          label={t('common:heightCm')}
          value={editor.heightCm}
          onChangeText={editor.setHeightCm}
          error={editor.fieldErrors.heightCm}
          keyboardType="numeric"
        />
        <Input
          label={t('common:weightKg')}
          value={editor.weightKg}
          onChangeText={editor.setWeightKg}
          error={editor.fieldErrors.weightKg}
          keyboardType="numeric"
        />
        <Input
          label={t('common:age')}
          value={editor.age}
          onChangeText={editor.setAge}
          error={editor.fieldErrors.age}
          keyboardType="numeric"
        />

        <Text className="mb-2 text-sm font-semibold">{t('common:gender')}</Text>
        <View className="mb-6">
          <SegmentedControl options={genderOptions} value={editor.gender} onChange={editor.setGender} />
        </View>

        <Text className="mb-2 text-sm font-semibold">{t('common:fitnessLevel')}</Text>
        <View className="mb-6">
          <SegmentedControl
            options={fitnessLevelOptions}
            value={editor.fitnessLevel}
            onChange={editor.setFitnessLevel}
          />
        </View>

        <Text className="mb-2 text-sm font-semibold">{t('common:goal')}</Text>
        <View className="mb-8">
          <SegmentedControl options={goalOptions} value={editor.goal} onChange={editor.setGoal} />
        </View>

        {editor.saveError && <Text className="mb-4 text-[#B00020]">{editor.saveError}</Text>}

        <View className="mb-3">
          <Button
            title={editor.isSaving ? t('common:saving') : t('common:save')}
            onPress={editor.save}
            disabled={editor.isSaving}
          />
        </View>
        <Button
          title={t('common:cancel')}
          variant="secondary"
          onPress={editor.cancelEditing}
          disabled={editor.isSaving}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <View className="mb-6 items-center">
        <View className="mb-3 h-20 w-20 items-center justify-center rounded-full bg-[#6200EE]">
          <Text className="text-2xl font-bold text-white">
            {user.firstName.charAt(0).toUpperCase()}
            {user.lastName.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text className="text-2xl font-bold">
          {user.firstName} {user.lastName}
        </Text>
      </View>

      <View className="mb-6 flex-row justify-around rounded-lg border border-[#eee] py-4">
        <View className="items-center">
          <Text className="text-xl font-bold">{totalWorkouts}</Text>
          <Text className="text-xs text-[#757575]">{t('profile:workouts')}</Text>
        </View>
        <View className="items-center">
          <Text className="text-xl font-bold">{user.heightCm}</Text>
          <Text className="text-xs text-[#757575]">{t('common:heightCm')}</Text>
        </View>
        <View className="items-center">
          <Text className="text-xl font-bold">{user.weightKg}</Text>
          <Text className="text-xs text-[#757575]">{t('common:weightKg')}</Text>
        </View>
        <View className="items-center">
          <Text className="text-xl font-bold">{user.age}</Text>
          <Text className="text-xs text-[#757575]">{t('common:age')}</Text>
        </View>
      </View>

      <View className="mb-8">
        <View className="flex-row justify-between border-b border-[#eee] py-3">
          <Text className="text-[#757575]">{t('common:gender')}</Text>
          <Text className="font-semibold">{t(`enums:gender.${user.gender}`)}</Text>
        </View>
        <View className="flex-row justify-between border-b border-[#eee] py-3">
          <Text className="text-[#757575]">{t('common:fitnessLevel')}</Text>
          <Text className="font-semibold">{t(`enums:fitnessLevel.${user.fitnessLevel}`)}</Text>
        </View>
        <View className="flex-row justify-between border-b border-[#eee] py-3">
          <Text className="text-[#757575]">{t('common:goal')}</Text>
          <Text className="font-semibold">{t(`enums:goal.${user.goal}`)}</Text>
        </View>
      </View>

      <Text className="mb-2 text-sm font-semibold">{t('profile:language')}</Text>
      <View className="mb-8">
        <SegmentedControl
          options={LANGUAGE_OPTIONS}
          value={i18n.language as SupportedLanguage}
          onChange={setAppLanguage}
        />
      </View>

      <View className="mb-3">
        <Button title={t('profile:editProfile')} onPress={editor.startEditing} />
      </View>

      {deletion.deleteError && <Text className="mb-4 text-[#B00020]">{deletion.deleteError}</Text>}

      <Button
        title={deletion.isDeleting ? t('common:saving') : t('profile:deleteProfile')}
        variant="danger"
        onPress={confirmDelete}
        disabled={deletion.isDeleting}
      />
    </ScrollView>
  );
}
