// Accounts as people see them: name, badge and state.
import { svg } from './ui.js';
export { who } from './links.js';

const SIGN = ['M0-17 15-8.500V8.500L0 17-15 8.500V-8.500Z', 'M-13-15H13V3Q13 13 0 17-13 13-13 3Z', 'M0-17 17 0 0 17-17 0Z', 'M-15 14V-3A15 15 0 0 1 15-3V14Z', 'M-16-12H16L0 17Z', 'M0-16A16 16 0 1 0 .01-16Z', 'M-14-14H14V14H-14Z'];
export const WORD = { 'signed-out': 'Signed out', stopped: 'Stopped', idle: 'Free', working: 'Working', limit: 'At its limit', error: 'Problem' };
export const letter = (name) => (/\d+/.exec(name)?.[0] ?? name[0] ?? '?').slice(0, 2).toUpperCase();
export const sign = (n, t) => { const words = t && svg('text', { y: n % SIGN.length === 4 ? 1 : 5, 'text-anchor': 'middle' }, t); return svg('svg', { viewBox: '-20 -20 40 40', class: 'sign', 'aria-hidden': 'true' }, svg('path', { d: SIGN[n % SIGN.length] }), words || svg('circle', { r: 4 })); };
