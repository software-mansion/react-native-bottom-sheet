import { defineConfig } from '@pandacss/dev';
import { basePreset } from '@swmansion/ui-components/preset';

// Generates the CSS for FooterSection.BrandStrip from @swmansion/ui-components,
// which ships its source and leaves that to the consumer. Its class names match
// the library's build, which also keeps Panda's default hashing and shorthands.
export default defineConfig({
  include: [
    './node_modules/@swmansion/ui-components/src/components/footer-section/brand-strip.tsx',
  ],
  // The library calls Panda through its own alias for the generated code.
  importMap: '@/styles/system',
  presets: ['@pandacss/preset-panda', basePreset],
  // The page brings its own element defaults.
  preflight: false,
});
