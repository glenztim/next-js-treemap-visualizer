import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/{shared,core,webview}/src/**/*.test.ts'],
  },
});
