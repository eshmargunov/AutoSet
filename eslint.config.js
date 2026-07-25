const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');
const globals = require('globals');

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
  prettierConfig,
];
