import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  // Only the app is served: worktree checkouts (.claude/worktrees), probe output (work/)
  // and reference material are neither scanned for dependencies nor watched — the dev
  // server hung crawling them.
  optimizeDeps: { entries: ['index.html'] },
  server: {port:5173,strictPort:true,watch:{ignored:['**/src-tauri/**','**/.claude/**','**/work/**','**/reference/**']}},
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
    // The simulation tests are long synchronous loops: each file runs in its
    // own process, and the shared warm-ups are made once up front.
    pool: 'forks',
    globalSetup: ['tests/globalSetup.ts'],
    setupFiles: ['tests/setup.ts'],
  },
} as any);
