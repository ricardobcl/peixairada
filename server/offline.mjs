// What a call to GitHub or Jira that fails says of the network (2026-12-26). A Mac asleep wakes by itself about once an
// hour, and once more as its lid opens, before its Wi-Fi is up: each of those was a failure like a refusal, and doubled
// the pause between polls up to half an hour, which the cards then waited with the network back. With no network nobody
// refused: asked again every minute, nothing doubled, and a pause from before a sleep ends with it.

export const OFFLINE_MS = 60_000;
const SLEPT_MS = 60_000;

const NO_NET =
  /error connecting to|no such host|dial tcp|network is (?:down|unreachable)|no route to host|fetch failed|\b(?:ENOTFOUND|EAI_AGAIN|ENETDOWN|ENETUNREACH|EHOSTUNREACH)\b/i;

/** Whether the call never got there, by what gh, git or fetch said. */
export const offline = said => NO_NET.test(String(said || ''));

/** Whether the Mac slept between two beats of a clock that beats every few seconds. */
export const slept = (before, now) => !!before && now - before > SLEPT_MS;
