// What you use of the board, counted (Settings › Usage › What you open and press, off until you turn it on): which kind of
// thing was opened, which key or button pressed, from where, and how many of those failed. One row a day for each, in the
// board's database and nowhere else, to tell what earns its place from what does not. The names are the board's own, held
// to USE_WHAT: a path, an address, a query or a chat fits none of them, so none can be kept by mistake. Some the server
// counts itself (counted.mjs): where a yes came from, and how many chats ask, work and are ready. A plugin's place and
// its tab beside a chat go by what the plugin calls them in its code, `place:<plugin>-<id>`: never what they opened on.
import { dbOpen, migrate, stmt, tx } from './db.mjs';
import { tracked } from './state.mjs';

const USE_STEPS = [
  `CREATE TABLE uses (
     day TEXT NOT NULL,
     what TEXT NOT NULL,
     place TEXT NOT NULL,
     times INTEGER NOT NULL,
     failed INTEGER NOT NULL,
     PRIMARY KEY (day, what, place)
   );`,
];

const USE_WHAT =
  /^(?:open:(?:pr|page|local|file|editor|ticket|commit|slack|mail|other)|(?:tab|place):[a-z][a-z0-9-]{0,64}|key:[a-z]{3,8}:[A-Z][A-Za-z0-9]{0,14}|press:[a-z][A-Za-z]{1,24}|offer:(?:sql|shell|other)|menu:(?:file|commit|ticket|pr|block|table)|chat:(?:list|key|banner|home|space|other)|yes:(?:typed|foot|banner|sitting|fish|standing)|fish:(?:line|told|back|open|pr|mend|review|ask|over|send|swim|later|undo|feed)|now:(?:asking|clauding|ready|samples))$/;

// where the press was; for a place: its button, the menu it stands in, ⌥⌘L, a banner, a plugin's own words
const USE_PLACES = ['terminal', 'words', 'bar', 'key', 'else', 'rail', 'menu', 'launcher', 'banner', 'plugin'];
const DAYS_KEPT = 90;

export const initUseStore = () => migrate('uses', USE_STEPS);

const dayAt = at => {
  const date = new Date(at);

  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');
};

const daysAgo = days => {
  const date = new Date();

  date.setDate(date.getDate() - days); // by the calendar: a day the clocks change is one too
  return dayAt(date);
};

const small = value => (Number.isInteger(value) && value > 0 ? Math.min(value, 1000) : 0);

/** A page's counts since it last said: `[{ what, place, times, failed }]`, those with a name of the board's kept. */
export function noteUses(uses) {
  if (!dbOpen() || !tracked('uses') || !Array.isArray(uses)) return 0;
  const good = uses.slice(0, 200).filter(use => USE_WHAT.test(use?.what) && USE_PLACES.includes(use.place));
  const day = dayAt(Date.now());

  tx(() => {
    for (const { what, place, times, failed } of good) {
      stmt(
        'INSERT INTO uses (day, what, place, times, failed) VALUES (?, ?, ?, ?, ?) ON CONFLICT (day, what, place) DO UPDATE SET times = times + excluded.times, failed = failed + excluded.failed',
      ).run(day, what, place, small(times), small(failed));
    }

    stmt('DELETE FROM uses WHERE day < ?').run(daysAgo(DAYS_KEPT));
  });

  return good.length;
}

let notCounted = ''; // why the last count of the server's own was not kept, said once

/** One of the server's own, counted beside what matters more — a line of a chat, a clock: a failure is logged. */
export function countUse(what, times = 1) {
  try {
    noteUses([{ what, place: 'else', times, failed: 0 }]);
    notCounted = '';
  } catch (error) {
    if (error.message !== notCounted) console.error(`[peixairada] a use not counted — ${error.message}`);
    notCounted = error.message;
  }
}

/** Each thing's counts over the last `days`, the most used first, and the first day there is a count of. */
export function usesSince(days = 14) {
  if (!dbOpen() || !tracked('uses')) return { days, from: null, uses: [] };

  return {
    days,
    from: stmt('SELECT MIN(day) AS day FROM uses').get().day,
    uses: stmt(
      'SELECT what, SUM(times) AS times, SUM(failed) AS failed FROM uses WHERE day > ? GROUP BY what ORDER BY times DESC, what',
    )
      .all(daysAgo(days))
      .map(row => ({ ...row })),
  };
}

/** Whether a thing was opened or pressed in the last `days`, while that is counted. */
export const usedLately = (what, days) =>
  dbOpen() && !!stmt('SELECT 1 FROM uses WHERE what = ? AND times > 0 AND day > ? LIMIT 1').get(what, daysAgo(days));

export const usesKept = () => ({
  uses: dbOpen() ? stmt("SELECT COALESCE(SUM(times), 0) AS n FROM uses WHERE what NOT LIKE 'now:%'").get().n : 0,
});

export function forgetUses() {
  if (dbOpen()) stmt('DELETE FROM uses').run();
}
