import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      include: [
        'src/lib/**/*.ts',
        'src/hooks/**/*.ts',
        'src/app/api/**/*.ts',
        'src/app/planner/**/*.tsx',
        'src/components/planner/**/*.tsx',
        'src/components/cities/**/*.tsx',
        'src/components/preloader/**/*.tsx',
        'src/components/scene/**/*.{ts,tsx}',
        'src/components/hud/**/*.tsx',
        'src/components/landmarks/**/*.tsx',
      ],
      exclude: ['src/lib/utils.ts', '**/*.d.ts'],
      thresholds: {
        statements: 90,
        branches: 90,
        functions: 90,
        lines: 90,
      },
    },
  },
});
