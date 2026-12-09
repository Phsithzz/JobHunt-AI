import nextJest from 'next/jest.js';

// next/jest compiles TypeScript with SWC and loads next.config and .env files.
const createJestConfig = nextJest({ dir: './' });

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  globalSetup: '<rootDir>/jest.global-setup.mjs',
};

export default createJestConfig(config);
