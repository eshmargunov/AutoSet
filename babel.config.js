module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
    // Lets `drizzle/migrations.js` `import ... from './0000_xxx.sql'` inline the
    // raw SQL as a string, instead of Metro trying to parse it as JS.
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
