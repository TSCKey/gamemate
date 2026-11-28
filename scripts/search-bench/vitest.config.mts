import { fileURLToPath } from 'url'
import { defineConfig } from 'vitest/config'

// The search benchmark (npm run bench:search): slow, so it is not part of npm test.
export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  test: {
    include: ['scripts/search-bench/**/*.bench.test.ts'],
    environment: 'node',
    testTimeout: 60 * 60_000,
    hookTimeout: 10 * 60_000
  }
})
