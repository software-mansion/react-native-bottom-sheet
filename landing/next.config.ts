import type { NextConfig } from 'next';

// The landing page renders the library itself on `react-native-web`, the same
// way the Docusaurus docs did: `react-native` resolves to `react-native-web`,
// and `.web.*` files win over their native counterparts. Next 16 builds with
// Turbopack, so only its resolver is configured.
const WEB_EXTENSIONS = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js'];
const EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'];

const nextConfig: NextConfig = {
  // Static export served by nginx in production.
  output: 'export',
  reactStrictMode: true,
  devIndicators: false,
  compiler: {
    define: {
      __DEV__: process.env.NODE_ENV === 'development' ? 'true' : 'false',
    },
  },
  transpilePackages: [
    '@swmansion/react-native-bottom-sheet',
    'react-native-web',
  ],
  turbopack: {
    resolveAlias: {
      'react-native': 'react-native-web',
    },
    resolveExtensions: [...WEB_EXTENSIONS, ...EXTENSIONS],
  },
};

export default nextConfig;
