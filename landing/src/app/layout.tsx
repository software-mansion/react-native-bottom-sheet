import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { Navbar } from '@/components/Navbar';
import { COLOR_MODE_SCRIPT } from '@/lib/colorModeScript';
import { SITE } from '@/lib/site';
import styles from './layout.module.css';
import './globals.css';

const ORGANIZATION_ID = 'https://swmansion.com/#organization';

// Same @id as swmansion.com, so engines read one company across both domains.
const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': ORGANIZATION_ID,
      'name': 'Software Mansion',
      'url': 'https://swmansion.com',
      'sameAs': [
        'https://github.com/software-mansion',
        'https://www.linkedin.com/company/software-mansion/',
        'https://twitter.com/swmansion',
        'https://www.youtube.com/c/SoftwareMansion',
      ],
    },
    {
      '@type': 'SoftwareSourceCode',
      'name': SITE.title,
      'description': SITE.tagline,
      'codeRepository': SITE.repository,
      'author': { '@id': ORGANIZATION_ID },
      'maintainer': { '@id': ORGANIZATION_ID },
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: SITE.title,
  alternates: { canonical: './' },
  twitter: { card: 'summary_large_image', images: 'img/cover.png' },
};

const RootLayout = ({ children }: { children: ReactNode }) => (
  // The color mode script sets data-theme before React hydrates.
  <html lang="en" dir="ltr" suppressHydrationWarning>
    <head>
      <script dangerouslySetInnerHTML={{ __html: COLOR_MODE_SCRIPT }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(STRUCTURED_DATA).replace(/</g, '\\u003c'),
        }}
      />
    </head>
    <body>
      <div className={styles.root}>
        <div role="region" aria-label="Skip to main content">
          <a className={styles.skipToContent} href="#main-content">
            Skip to main content
          </a>
        </div>
        <Navbar />
        <div id="main-content" className={styles.main}>
          {children}
        </div>
      </div>
    </body>
  </html>
);

export default RootLayout;
