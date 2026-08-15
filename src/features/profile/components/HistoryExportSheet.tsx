import type BottomSheet from '@gorhom/bottom-sheet';
import { forwardRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { spacing } from '@/theme/tokens';

import { isValidEmail } from '../historyExport';

type Props = {
  isExporting: boolean;
  error: string | null;
  onSubmit: (email: string) => void;
};

export const HistoryExportSheet = forwardRef<BottomSheet, Props>(function HistoryExportSheet(
  { isExporting, error, onSubmit },
  ref,
) {
  const { t } = useTranslation('profile');
  const [email, setEmail] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  function handleSend() {
    const trimmed = email.trim();
    if (!isValidEmail(trimmed)) {
      setValidationError(t('historyExport.invalidEmail'));
      return;
    }
    setValidationError(null);
    onSubmit(trimmed);
  }

  return (
    <Sheet
      ref={ref}
      snapPoints={['55%']}
      // Fresh field on every open (index 0), same reset-on-reopen pattern as
      // ExerciseFilterSheet — a leftover email/error from a previous attempt
      // shouldn't greet the user the next time they open this sheet.
      onChange={(index) => {
        if (index === 0) {
          setEmail('');
          setValidationError(null);
        }
      }}
    >
      <Text variant="title" style={{ marginBottom: spacing.sm }}>
        {t('historyExport.title')}
      </Text>
      <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.lg }}>
        {t('historyExport.hint')}
      </Text>
      <Input
        label={t('historyExport.emailLabel')}
        placeholder={t('historyExport.emailPlaceholder')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={validationError ?? error ?? undefined}
      />
      <View style={{ marginTop: spacing.sm }}>
        <Button
          label={isExporting ? t('historyExport.sending') : t('historyExport.send')}
          onPress={handleSend}
          disabled={isExporting}
        />
      </View>
    </Sheet>
  );
});
