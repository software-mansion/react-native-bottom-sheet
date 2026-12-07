'use client';

import { useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FooterSection } from '@swmansion/ui-components';

import { useColorMode } from '@/lib/colorMode';

/**
 * Software Mansion's products on the rim of a slow wheel that the mouse or a
 * finger can spin, or on a scrolling strip on phones: the shared footer brand
 * strip, with the logos from the brand service.
 *
 * It sits on a sheet, which must not move when a logo is dragged:
 * - The sheet's body stops mouse presses before they reach the sheet, which
 *   would also hide them from React's listeners at the document. So the wheel
 *   renders in its own React root, whose listeners sit below that body.
 * - The sheet follows touches from `touchstart`, which the wheel doesn't use,
 *   so that stops at the logos.
 */
export const LogoWheel = () => {
  const { colorMode = 'light' } = useColorMode();
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<Root | null>(null);

  useEffect(() => {
    const container = document.createElement('div');
    host.current!.append(container);
    const wheel = createRoot(container);
    root.current = wheel;

    const onTouchStart = (event: TouchEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest('[data-orbit-inner]') !== null
      ) {
        event.stopPropagation();
      }
    };
    container.addEventListener('touchstart', onTouchStart, { passive: true });

    return () => {
      root.current = null;
      container.removeEventListener('touchstart', onTouchStart);
      // Unmounting a root while this one renders isn't allowed.
      setTimeout(() => {
        wheel.unmount();
        container.remove();
      });
    };
  }, []);

  useEffect(() => {
    root.current?.render(<FooterSection.BrandStrip theme={colorMode} />);
  }, [colorMode]);

  return <div ref={host} />;
};
