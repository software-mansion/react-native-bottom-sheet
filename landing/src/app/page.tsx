import type { Metadata } from 'next';

import { BrowserLanding } from '@/components/landing';
import landing from '@/components/landing/landing.module.css';
import { fetchStarCount } from '@/lib/github';
import { SITE } from '@/lib/site';

const TITLE = `Native mechanics. Your surface. | ${SITE.title}`;
const DESCRIPTION =
  'Gestures, snapping, and scroll coordination run in native code on iOS and Android, and in JavaScript on the web. Everything you see is plain React Native.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    images: 'img/cover.png',
    locale: 'en',
    url: './',
  },
};

const Home = async () => (
  <main className={landing.landing}>
    <BrowserLanding stars={await fetchStarCount()} />
  </main>
);

export default Home;
