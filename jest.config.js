/** @type {import('jest').Config} */
module.exports = {
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/__tests__/testUtils/'],
  moduleNameMapper: {
    // Redirects the real expo-sqlite client to an in-memory better-sqlite3
    // instance for tests, so files importing '@/db/client' (e.g. workout/api.ts)
    // get real SQL semantics without touching a native expo module. Must be
    // listed before the generic '@/*' mapping below since moduleNameMapper
    // entries are matched in order and the first match wins.
    '^@/db/client$': '<rootDir>/__tests__/testUtils/dbClient.ts',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
