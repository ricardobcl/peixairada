// Who has waited on you, for the status bar's fish (2026-12-24), while the setup's `fish` is on: worked out from what the
// PRs place knows (prs/desk.mjs), so it asks GitHub nothing of its own. The pages say each once, the first of them there
// is somebody at: which were said is kept here, over a restart.
import { keepValue, keptValue } from '../db.mjs';
import { lastRows } from '../prs/desk.mjs';
import { prStatus } from '../prs/status.mjs';
import { setup } from '../setup.mjs';
import { broadcast, overhear } from '../sse.mjs';
import { indexing } from '../state.mjs';
import { WAITED_MS, waitedOn } from './model.mjs';
import { talkMark } from './talk.mjs';

const LEAST_MS = Number(process.env.FISH_WAITED_MS ?? WAITED_MS);

export const FISH_TICK_MS = Number(process.env.FISH_TICK_MS || 30_000);

const SAID = 'fish:said';
const SAID_KEPT = 200;
/** @type {Set<string> | null} */
let said = null;
let waiting = [];
let told = '';

export const fishOn = () => !!setup.fish;

const saidKeys = () => {
  if (said) return said;

  try {
    said = new Set(JSON.parse(keptValue(SAID)?.value || '[]'));
  } catch {
    said = new Set(); // not the list it was: each is said once more
  }

  return said;
};

const askedAt = url => {
  const facts = prStatus.get(url)?.facts;

  return (facts?.asked && facts.askedAt) || '';
};

/** What a page draws the fish by; null while it is off. */
export const fishState = () =>
  fishOn() ? { waits: waiting.map(one => ({ ...one, said: saidKeys().has(one.key) })), talk: talkMark() } : null;

/** The pages told, when what they draw it by changed. */
export function tell() {
  const state = JSON.stringify(fishState());

  if (state === told) return;
  told = state;
  broadcast('fish', fishState());
}

/** Looked at again: on a clock, and as the PRs place hears of a change. */
export function fishTick() {
  if (indexing) return;
  waiting = setup.fish?.prs ? waitedOn(lastRows(), askedAt, Date.now(), LEAST_MS) : [];
  tell();
}

/** Said to you by a page: never again, for this request, though it stops waiting for a while (its checks fail) and is back. */
export function fishSaid(keys) {
  said = new Set([...saidKeys(), ...keys].slice(-SAID_KEPT));
  keepValue(SAID, JSON.stringify([...said]));
  tell();
}

/** At boot: the switch flipped, or a PR moved, is heard at once. */
export function initFish() {
  overhear.add(event => {
    if (event === 'config' || (event === 'desk' && fishOn())) fishTick();
  });
}
