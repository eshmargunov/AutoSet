import { useState } from 'react';
import { View } from 'react-native';

import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { CloseIcon } from '@/components/ui/CloseIcon';
import { EmptyState } from '@/components/ui/EmptyState';
import { IconButton } from '@/components/ui/IconButton';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Metric } from '@/components/ui/Metric';
import { Screen } from '@/components/ui/Screen';
import { SearchField } from '@/components/ui/SearchField';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { colors, radii, spacing, type TypographyVariant } from '@/theme/tokens';

const TYPOGRAPHY_VARIANTS: TypographyVariant[] = [
  'display',
  'pageTitle',
  'sectionTitle',
  'title',
  'sectionLabel',
  'bodyStrong',
  'body',
  'caption',
  'micro',
  'numeric',
  'numericHero',
];

// Visual regression surface for the design system (design-system hardening
// pass, see AutoSet_esign_System_Hardening_Handoff.md §12). Not linked from
// any in-app navigation — reach it during development by navigating to
// /dev/design-system directly. Renders nothing outside __DEV__ so it can't
// accidentally ship as a reachable production screen.
export default function DesignSystemScreen() {
  if (!__DEV__) return null;

  return (
    <Screen variant="pushed" scroll contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
      <AppBar back title="Design system" titleVariant="pageTitle" />

      <GallerySection label="Typography">
        {TYPOGRAPHY_VARIANTS.map((variant) => (
          <View key={variant} style={{ marginBottom: spacing.sm }}>
            <Text variant="micro" color="textTertiary">
              {variant}
            </Text>
            <Text variant={variant} style={variant === 'sectionLabel' ? { textTransform: 'uppercase' } : undefined}>
              The quick brown fox
            </Text>
          </View>
        ))}
      </GallerySection>

      <GallerySection label="Button">
        <View style={{ gap: spacing.sm }}>
          <Button label="Primary" variant="primary" onPress={() => {}} />
          <Button label="Secondary" variant="secondary" onPress={() => {}} />
          <Button label="Ghost" variant="ghost" onPress={() => {}} />
          <Button label="Danger" variant="danger" onPress={() => {}} />
          <Button label="Success" variant="success" onPress={() => {}} />
          <Button label="Disabled" variant="primary" disabled onPress={() => {}} />
        </View>
      </GallerySection>

      <GallerySection label="IconButton">
        <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
          <IconButton accessibilityLabel="Plain" variant="plain">
            {(color) => <CloseIcon size={16} color={color} />}
          </IconButton>
          <IconButton accessibilityLabel="Surface" variant="surface">
            {(color) => <CloseIcon size={16} color={color} />}
          </IconButton>
          <IconButton accessibilityLabel="Small" variant="surface" size="small">
            {(color) => <CloseIcon size={14} color={color} />}
          </IconButton>
          <IconButton accessibilityLabel="Disabled" variant="surface" disabled>
            {(color) => <CloseIcon size={16} color={color} />}
          </IconButton>
        </View>
      </GallerySection>

      <GallerySection label="Callout">
        <View style={{ gap: spacing.sm }}>
          <Callout tone="neutral" title="Neutral">
            Informational message.
          </Callout>
          <Callout tone="success" title="Success">
            Personal record message.
          </Callout>
          <Callout tone="warning" title="Warning">
            Deload recommendation.
          </Callout>
          <Callout tone="danger" title="Danger">
            Validation error summary.
          </Callout>
        </View>
      </GallerySection>

      <GallerySection label="Metric">
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
          <Metric variant="compact" label="Volume" value={12480} unit="kg" />
          <Metric variant="compact" label="Sets" value={18} />
          <Metric variant="compact" label="Time" value="54m" />
        </View>
        <Metric variant="hero" label="Workouts logged" value={142} />
        <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
          <Metric variant="delta" label="+2.5 kg vs last session" tone="success" />
          <Metric variant="delta" label="Below target volume this week" tone="warning" />
        </View>
      </GallerySection>

      <GallerySection label="List">
        <Text variant="caption" color="textTertiary" style={{ marginBottom: spacing.xs }}>
          ListGroup
        </Text>
        <ListGroup>
          <ListRow
            leading={
              <View style={{ width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.success }} />
            }
            title="Row with leading"
          />
          <ListRow title="Row with subtitle" subtitle="Secondary line of detail" />
          <ListRow title="Row with trailing" trailing={<Text color="textTertiary">→</Text>} />
        </ListGroup>

        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.lg, marginBottom: spacing.xs }}>
          Virtualized grouped-row positions
        </Text>
        <ListRow groupedPosition="first" title="First" subtitle="groupedPosition=&quot;first&quot;" />
        <ListRow groupedPosition="middle" title="Middle" subtitle="groupedPosition=&quot;middle&quot;" />
        <ListRow groupedPosition="last" title="Last" subtitle="groupedPosition=&quot;last&quot;" />
      </GallerySection>

      <GallerySection label="SearchField">
        <Text variant="caption" color="textTertiary">
          empty
        </Text>
        <SearchFieldExample />
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.md }}>
          focused (autoFocus — tap elsewhere to blur)
        </Text>
        <SearchFieldExample autoFocus />
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.md }}>
          filled
        </Text>
        <SearchFieldExample initialValue="Bench press" />
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.md }}>
          disabled
        </Text>
        <SearchFieldExample initialValue="Bench press" disabled />
      </GallerySection>

      <GallerySection label="EmptyState">
        <Text variant="caption" color="textTertiary">
          text only
        </Text>
        <EmptyState title="No results" description="Try a different search term." />
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.md }}>
          with action
        </Text>
        <EmptyState
          title="No workouts yet"
          description="Start your first session to see it here."
          primaryAction={<Button label="Start workout" onPress={() => {}} />}
        />
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.md }}>
          compact
        </Text>
        <EmptyState compact title="Nothing this week" />
      </GallerySection>
    </Screen>
  );
}

function GallerySection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: spacing.xl }}>
      <SectionHeader label={label} />
      {children}
    </View>
  );
}

// Standalone-focus-state harness — SearchField owns `isFocused` internally
// (design-system hardening pass §4), so demonstrating each visual state here
// just means driving its external props (value/disabled/autoFocus).
function SearchFieldExample({
  initialValue = '',
  autoFocus,
  disabled,
}: {
  initialValue?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <SearchField
      value={value}
      onChangeText={setValue}
      placeholder="Search exercises"
      onClear={() => setValue('')}
      clearAccessibilityLabel="Clear search"
      autoFocus={autoFocus}
      disabled={disabled}
    />
  );
}
