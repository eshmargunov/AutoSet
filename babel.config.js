module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
    // Lets `drizzle/migrations.js` `import ... from './0000_xxx.sql'` inline the
    // raw SQL as a string, instead of Metro trying to parse it as JS.
    // 'react-native-worklets/plugin' must stay last (Reanimated 4 requirement).
    plugins: [['inline-import', { extensions: ['.sql'] }], 'react-native-worklets/plugin'],
  };
};
