// The status bar's fish as an agent, the part with no state and no I/O (2026-12-24): its switch as the setup keeps it,
// and who has waited on you. A review asked of you, or asked again, waits once two of your working hours have gone by,
// so one asked on a Friday evening is Monday's; and it is said within them (`inHours`). A holiday counts as a working day.
import { waits } from '../prs/rows.mjs';

const HOUR = 3600_000;

export const WAITED_MS = 2 * HOUR;
const DAY_FROM = 9.5; // Monday to Friday, on this Mac's clock
const DAY_TO = 18.5;

/** The setup's `fish`: null for off, else which of its lines it says. */
export function cleanFish(value) {
  if (value === null) return { fish: null };

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'fish: expected {prs, back}, or null' };
  }

  return { fish: { prs: value.prs !== false, back: value.back !== false } };
}

/** The fish as the board runs it: on, with both its lines, till the setup says otherwise. */
export const fishOf = setup => (setup.fish === undefined ? cleanFish({}).fish : setup.fish);

/** The working time between two moments, in ms. */
export function workedMs(from, to) {
  let total = 0;

  if (!(to > from)) return 0;

  for (const day = new Date(new Date(from).setHours(0, 0, 0, 0)); day.getTime() < to; day.setDate(day.getDate() + 1)) {
    if (day.getDay() % 6 === 0) continue;
    const at = hour => new Date(day).setHours(Math.floor(hour), (hour % 1) * 60, 0, 0);

    total += Math.max(0, Math.min(to, at(DAY_TO)) - Math.max(from, at(DAY_FROM)));
    if (total > 1000 * HOUR) break; // longer than anybody needs told
  }

  return total;
}

/** Whether `at` is within your working hours, by this Mac's clock. */
export function inHours(at = Date.now()) {
  const date = new Date(at);
  const hour = date.getHours() + date.getMinutes() / 60;

  return date.getDay() % 6 !== 0 && hour >= DAY_FROM && hour < DAY_TO;
}

/** Someone else's PR whose review is still yours to give: one whose author also wrote since your last word is a `reply`
 *  in the PRs place, and its review no less asked, but for a draft or one whose checks fail (a `review` like that is its
 *  author's there already). A bot is nobody who waits. */
const reviewAsked = row =>
  !row.bot &&
  (row.group === 'review' || (row.group === 'reply' && !row.mine && row.state !== 'draft' && row.checks !== 'fail'));

/** The reviews that have waited, the longest first. `askedAt(url)`: when it was asked of you, '' for not asked. */
export function waitedOn(rows, askedAt, now = Date.now(), least = WAITED_MS) {
  return rows
    .filter(row => reviewAsked(row) && row.looked && waits(row))
    .map(row => ({ row, since: askedAt(row.url) }))
    .filter(({ since }) => since && workedMs(Date.parse(since), now) >= least)
    .sort((left, right) => left.since.localeCompare(right.since))
    .map(({ row, since }) => ({
      key: `${row.url} ${since}`,
      url: row.url,
      name: `${row.repo.split('/')[1]}#${row.number}`,
      number: row.number,
      title: row.title,
      author: row.author,
      since,
      chat: row.chat?.title || '',
      read: row.claude?.state === 'ready' ? row.why : '',
    }));
}
