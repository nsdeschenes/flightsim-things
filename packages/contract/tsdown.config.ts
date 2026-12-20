import {defineConfig} from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts', 'src/openai.ts', 'src/flights.ts', 'src/tables.ts'],
  format: 'esm',
  dts: true,
  fixedExtension: false,
  clean: true,
  platform: 'browser',
});
