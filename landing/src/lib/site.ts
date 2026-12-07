/** Site-wide constants for the landing page. */
export const SITE = {
  title: 'React Native Bottom Sheet',
  tagline:
    'Bottom-sheet components for React Native, native on iOS and Android and running on the web',
  /** Where the page is served, for absolute URLs in its metadata. */
  url:
    process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bottomsheet.swmansion.com/',
  /** The documentation site, hosted separately from the landing page. */
  docsUrl:
    process.env.NEXT_PUBLIC_DOCS_URL ??
    'https://docs.swmansion.com/react-native-bottom-sheet/docs',
  repository: 'https://github.com/software-mansion/react-native-bottom-sheet',
};

export const docsHref = (path = '') =>
  `${SITE.docsUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
