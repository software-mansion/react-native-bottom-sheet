'use client';

import { useIsBrowser } from '@/lib/colorMode';
import { Hero, HeroPoster } from './Hero';
import { SlideStack } from './SlideStack';
import { Ending } from './slides/Ending';

/** The hero, with the Software Mansion ending a sheet that rises over it. */
const Landing = ({ stars }: { stars: number | null }) => (
  <SlideStack
    hero={<Hero stars={stars} />}
    sheet={<Ending />}
    label="Software Mansion"
  />
);

/**
 * The sheets measure the window, so they mount in the browser. Until then, and
 * on the server, the hero's copy stands in, in the same place. `stars` is the
 * repository's star count, fetched on the server, or `null` without it.
 */
export const BrowserLanding = ({ stars }: { stars: number | null }) =>
  useIsBrowser() ? <Landing stars={stars} /> : <HeroPoster stars={stars} />;
