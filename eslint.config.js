const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');
const globals = require('globals');

// Color-bearing style keys the raw-color guardrail below checks — deliberately
// excludes `shadowColor` (near-universally black/a physical shadow constant,
// not a design decision — see AutoSet_esign_System_Hardening_Handoff.md §8
// "Important distinction").
const COLOR_KEYS = '/^(backgroundColor|borderColor|color|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor)$/';
const RADIUS_KEYS =
  '/^(borderRadius|borderTopLeftRadius|borderTopRightRadius|borderBottomLeftRadius|borderBottomRightRadius)$/';

// Design-system hardening pass (AutoSet_esign_System_Hardening_Handoff.md
// §13 "Add guardrails") — flags raw hex/rgba colors, raw fontSize/lineHeight,
// and raw borderRadius numbers creeping back into the shared component
// layer, where a `colors.*` / `typography.*` / `radii.*` token should be
// used instead. A named local constant (e.g. `const SMALL_RADIUS = 11`) is
// not flagged — only literal values written directly in a style object are.
const noRawDesignValues = [
  'error',
  {
    selector: `Property[key.name=${COLOR_KEYS}] Literal[value=/^#[0-9a-fA-F]{3,8}$/]`,
    message: 'Raw hex color — use a `colors.*` token from src/theme/tokens.ts instead.',
  },
  {
    selector: `Property[key.name=${COLOR_KEYS}] Literal[value=/^rgba?\\(/]`,
    message: 'Raw rgb()/rgba() color — use a `colors.*` token from src/theme/tokens.ts instead.',
  },
  {
    selector: "Property[key.name='fontSize'][value.type='Literal']",
    message: 'Raw fontSize — use a `typography.*` variant via the Text component instead.',
  },
  {
    selector: "Property[key.name='lineHeight'][value.type='Literal']",
    message: 'Raw lineHeight — use a `typography.*` variant via the Text component instead.',
  },
  {
    selector: `Property[key.name=${RADIUS_KEYS}][value.type='Literal']`,
    message: 'Raw borderRadius — use a `radii.*` token, or a named local constant if the value is component-specific anatomy, instead of a bare number.',
  },
];

module.exports = [
  {
    ignores: ['dist/*', '.expo/*', 'drizzle/*', '**/*.generated.ts', 'design_handoff_exercises_tab/*'],
  },
  ...expoConfig,
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    // Everything under the design-system layer, minus components not yet
    // brought into this pass — DateField/Input are the project's low-level
    // TextInput wrappers (the handoff's own "approved low-level input"
    // carve-out, §13 "Typography"). BottomLiveActivity was excepted for the
    // same "predates this pass" reason until its own hardening pass (now
    // fully tokenized — colors.onPrimarySecondary/onPrimarySurface,
    // typography.* variants via Text, named local radius constants — see
    // DESIGN_SYSTEM.md §3); removed from this list rather than left in it.
    // Widen this list down as DateField/Input get migrated too, rather than
    // widening it up.
    files: ['src/components/ui/**/*.{ts,tsx}'],
    ignores: ['src/components/ui/DateField.tsx', 'src/components/ui/Input.tsx'],
    rules: {
      'no-restricted-syntax': noRawDesignValues,
    },
  },
  {
    // New/fully-migrated routes only — not every screen under app/** has
    // been through this hardening pass yet (see the handoff's own "do not
    // block the entire legacy codebase" guidance).
    // `*` rather than a literal `[id]` segment — `[`/`]` are glob
    // metacharacters, so a literal bracketed folder name needs escaping or
    // (simpler, and just as unambiguous here) a wildcard.
    files: ['app/(tabs)/index.tsx', 'app/(tabs)/exercises.tsx', 'app/workout/*/add.tsx', 'app/dev/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': noRawDesignValues,
    },
  },
  prettierConfig,
];
