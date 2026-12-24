import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/{shared,core}/src/**/*.test.ts'],
  },
});
