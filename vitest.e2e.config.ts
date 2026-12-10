import { defineConfig } from 'vitest/config'

// E2E drives a real Chrome against `vite preview` (needs a prior `npm run build`). Unit tests use the default config.
export default defineConfig({
  test: { include: ['e2e/**/*.e2e.ts'], testTimeout: 60_000, hookTimeout: 60_000, fileParallelism: false },
})
