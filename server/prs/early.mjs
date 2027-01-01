// Read before you open it (2026-12-23): a PR whose review is asked of you, or whose author pushed after yours, is read by
// Claude as if you had pressed Review — while the setup's `auto.early` is on, off at first. What it wrote waits in the
// PRs place like any review of its: nothing of it is posted, but by a standing yes of yours (loops/outbox.mjs).
//   · Only what comes after the switch is on (`since`), and each request once: one you stopped, or put away, is not read
//     again till its author asks or pushes again.
//   · A PR a chat of yours holds is that chat's, which looks again by itself (waits.mjs); one a loop reviews is the loop's.
//   · A push is let settle, and the limits are every loop's (holdOf), with a day's cap of its own.
import { autoOf } from '../auto.mjs';
import { holdOf } from '../loops/engine.mjs';
import { noBox } from '../loops/goals/box.mjs';
import { askReview, deskItem, REVIEW_ID } from '../loops/goals/desk.mjs';
import { reviewerOf } from '../loops/goals/reviews.mjs';
import { setup } from '../setup.mjs';
import { deskRows } from './desk.mjs';
import { prStatus } from './status.mjs';

const BOOT = new Date().toISOString(); // switched on by hand in the setup file: from here on
const SETTLE_MS = Number(process.env.EARLY_SETTLE_MS || 2 * 60_000);

/** When a PR last became yours to review: asked, or pushed to after your review. '' for neither. */
function askedOf(url) {
  const info = prStatus.get(url);
  const pushed = info?.facts?.r?.pushed ? info.turn?.at || '' : '';
  const asked = info?.facts?.asked ? info.facts.askedAt || '' : '';

  return pushed > asked ? pushed : asked;
}

/** Whether a row is one to read now: asked of you since it was switched on, settled, and nobody's at it. */
function toRead(row, since, now) {
  if (row.tab !== 'yours' || row.group !== 'review' || row.away || row.old || !row.looked) return false;
  if (row.claude && row.claude.state !== 'ready') return false;
  const asked = askedOf(row.url);

  if (!asked || asked <= since || now - Date.parse(asked) < SETTLE_MS) return false;
  const item = deskItem(row.url);

  if (item?.data?.early === `${asked} ${row.head}`) return false;
  if (row.claude) return item?.saw?.head !== row.head && !!item?.data?.early; // read early, and moved since
  return item?.saw?.head !== row.head && !row.chat && !reviewerOf(row.url);
}

/** The clock: the first of them, one a tick. */
export function earlyTick(now = Date.now()) {
  const { early } = autoOf(setup);

  if (!early.on || noBox()) return;
  const row = deskRows(now).findLast(one => toRead(one, early.since || BOOT, now)); // the oldest first

  if (!row || holdOf({ id: REVIEW_ID, do: 'goal', perDay: early.perDay }, now)) return;

  try {
    const item = askReview(row.url, 'early');

    item.data = { ...item.data, early: `${askedOf(row.url)} ${row.head}` };
  } catch (error) {
    console.error(`[peixairada] ${row.url} not read early — ${error.message}`);
  }
}
