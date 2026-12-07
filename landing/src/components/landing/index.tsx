'use client';

import { useIsBrowser } from '@/lib/colorMode';
import { Hero, HeroPoster } from './Hero';
import { SlideStack } from './SlideStack';
import { Ending } from './slides/Ending';

/** The hero, with the Software Mansion ending a sheet that rises over it. */
const Landing = () => (
  <SlideStack hero={<Hero />} sheet={<Ending />} label="Software Mansion" />
);

/**
 * Renders the static poster during SSR and hydration, then mounts the live
 * sheets once the browser is ready (replacing Docusaurus's `BrowserOnly`).
 */
export const BrowserLanding = () => {
  const isBrowser = useIsBrowser();
  return isBrowser ? <Landing /> : <HeroPoster />;
};
