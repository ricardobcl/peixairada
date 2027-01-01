// What a call to GitHub or Jira that fails says of the network (2026-12-26). A Mac asleep wakes by itself about once an
// hour, and once more as its lid opens, before its Wi-Fi is up: each of those was a failure like a refusal, and doubled
// the pause between polls up to half an hour, which the cards then waited with the network back. With no network nobody
// refused: asked again every minute, nothing doubled, and a pause from before a sleep ends with it.

import { COMPUTER } from '../lib/platform.mjs';

export const OFFLINE_MS = 60_000;
const SLEPT_MS = 60_000;

const NO_NET =
  /error connecting to|no such host|dial tcp|network is (?:down|unreachable)|no route to host|fetch failed|\b(?:ENOTFOUND|EAI_AGAIN|ENETDOWN|ENETUNREACH|EHOSTUNREACH)\b/i;

/** Whether the call never got there, by what gh, git or fetch said. */
export const offline = said => NO_NET.test(String(said || ''));

/** Whether the Mac slept between two beats of a clock that beats every few seconds. */
export const slept = (before, now) => !!before && now - before > SLEPT_MS;

const NAP_MS = 15 * 60_000; // a sleep worth a word
const NAP_GAP_MS = 5 * 60_000; // awake for less, in the dark: the same sleep
const NAP_SAID_MS = 20 * 60_000; // how long after it what moved is told as having moved meanwhile
const hours = ms => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The Mac's last sleep, by the beats of one such clock: `beat` each time, `said` for what is told soon after it. */
export function naps() {
  let last = 0;
  let nap = { from: 0, till: 0 };

  return {
    beat(now) {
      if (slept(last, now)) nap = { from: last - nap.till < NAP_GAP_MS ? nap.from : last, till: now };
      last = now;
    },
    said: now =>
      nap.till - nap.from > NAP_MS && now - nap.till < NAP_SAID_MS
        ? `The ${COMPUTER} slept from ${hours(nap.from)} to ${hours(nap.till)}`
        : '',
  };
}
