const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  // Mirror tsconfig.json, which maps "@/*" to "./*" (the repo root).
  //
  // This previously listed '^@/(.*)$' -> '<rootDir>/src/$1' FIRST. Jest applies
  // moduleNameMapper in order and stops at the first match, so that catch-all
  // shadowed every specific alias below it: '@/lib/foo' resolved to 'src/lib/foo',
  // which does not exist. Any test touching a '@/lib/*' import failed to resolve.
  // A single root-relative rule matches production resolution exactly.
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  collectCoverageFrom: [
    'components/**/*.{js,jsx,ts,tsx}',
    'lib/**/*.{js,jsx,ts,tsx}',
    'hooks/**/*.{js,jsx,ts,tsx}',
    'app/**/*.{js,jsx,ts,tsx}',
    'src/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
    '!**/coverage/**',
    '!**/jest.config.js',
  ],
  coverageThreshold: {
    // Thresholds for tested components only
    './components/ui/Button.tsx': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    './components/ui/Card.tsx': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    './components/ui/Input.tsx': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
  },
  testMatch: [
    '**/__tests__/**/*.[jt]s?(x)',
    '**/?(*.)+(spec|test).[jt]s?(x)',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/.next/',
    '/e2e/',
    // Scratch git worktrees under .claude/ contain full copies of the repo, so
    // every suite was being collected and run three extra times.
    '/.claude/',
    '/remotion/',
  ],
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig)
