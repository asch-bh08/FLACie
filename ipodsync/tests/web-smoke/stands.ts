import type { Page } from '@playwright/test';

/** Waits until nothing in [sel] is on its way in any more: the page, and what is on it, which comes a moment after the page (each button, each cover, one after
 *  another). The page alone was waited for on 24 Dec, and on a slow machine its buttons were still 62 of their 64 px and 7 px low. What goes on for ever (a pulse)
 *  or follows the finger (a scroll timeline) does not count. */
export const stands = (page: Page, sel: string) => page.waitForFunction((sel) => {
  const w = window as any, e = document.querySelector(sel); if (!e) return false;
  const moving = e.getAnimations({ subtree: true }).some((a) => a.timeline === document.timeline && a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime ?? 0)));
  if (moving || w.__standsOf !== e) { w.__standsOf = e; w.__stands = 0; if (moving) return false; }
  w.__stands ||= performance.now(); return performance.now() - w.__stands > 400;   // (still for a moment: the next one may only be about to start)
}, sel, { timeout: 15_000, polling: 50 });
