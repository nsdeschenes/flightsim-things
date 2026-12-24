import {resolve} from 'node:path';
import {defineConfig} from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@flightsim-things\/contract\/(flights|openai|tables)$/,
        replacement: resolve('packages/contract/src/$1.ts'),
      },
      {
        find: /^@flightsim-things\/(contract|db)$/,
        replacement: resolve('packages/$1/src/index.ts'),
      },
    ],
  },
  test: {include: ['packages/{db,electron}/src/**/*.test.ts']},
});
