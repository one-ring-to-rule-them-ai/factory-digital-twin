/**
 * Phone and small-tablet layout. Below this breakpoint the HUD switches from the desktop frame
 * (rail · 3D · panel) to the mobile layout: full-screen 3D, a compact top bar and a bottom sheet.
 * Portrait phones and small tablets match on width, landscape phones on height.
 */
import { useEffect, useState } from 'react';

export const MOBILE_QUERY = '(max-width: 900px), (max-height: 500px) and (max-width: 1000px)';

export function matches(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/** True when the mobile layout applies right now (no subscription). */
export const isMobileLayout = () => matches(MOBILE_QUERY);

export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export const useIsMobile = () => useMediaQuery(MOBILE_QUERY);
