// The parts of the board on trial (2026-12-31), each behind a switch in Settings › Experimental, off at first. What is
// off costs nothing and shows nothing: no row, no key, no tool of a Claude's, no clock of its own. A board from before
// the switches keeps on what it has used, known by what that left behind; a new one has nothing to know it by.
import { dbOpen, keptValue, stmt } from './db.mjs';
import { boardLoops, sayLoops } from './loops/engine.mjs';
import { store } from './loops/store.mjs';
import { configUnread, setup } from './setup.mjs';
import { broadcast } from './sse.mjs';
import { favChats, saveState, setTrials, TRIAL_KINDS, trials } from './state.mjs';

/** Whether any of these was ever counted (uses.mjs), while uses are. */
const counted = (...names) =>
  names.some(name => !!stmt('SELECT 1 FROM uses WHERE what = ? AND times > 0 LIMIT 1').get(name));

const talkKept = () => {
  const kept = keptValue('fish:talk')?.value;

  return !!kept && kept !== '[]';
};

/** Whether a loop with a goal goes on: one that is on, or that asks you something still. */
export const kindsGoOn = () =>
  Object.keys(store.handing).length > 0 ||
  boardLoops().some(
    loop =>
      loop.do === 'goal' &&
      !store.goals[loop.id]?.ended &&
      (loop.on !== false || store.goals[loop.id]?.items?.some(item => !item.left && /^(?:ask|work)$/.test(item.state))),
  );

/** @type {Record<string, () => boolean>} what each leaves behind once used */
const USED = {
  goals: () => !!stmt('SELECT 1 FROM goals LIMIT 1').get(), // one that ended too
  talk: () => !!setup.fish || talkKept() || counted('fish:ask'), // in the setup, the fish was turned on by hand
  pages: () => counted('press:pointPage', 'press:sharePage'),
  lunch: () => !!setup.lunch,
  space: () => Object.keys(favChats).length > 0 || counted('key:altcmd:KeyX', 'chat:space'), // …and by its page (settings/trials.js)
  kinds: kindsGoOn,
};

/** Once, at the boot of a board that has none said yet: the database open and the setup read. */
export function settleTrials() {
  if (trials) return;
  const given = process.env.TRIALS; // a test's server: `all`, or their names

  if (given === undefined && (configUnread || !dbOpen())) return; // what was used can't be told: at the next start
  const has = kind => (given === undefined ? USED[kind]() : given === 'all' || given.split(',').includes(kind));

  try {
    setTrials(Object.fromEntries(TRIAL_KINDS.map(kind => [kind, has(kind)])));
  } catch (error) {
    // a table this boot could not make: no reason to have no board
    return console.error(`[peixairada] what is on trial stays off till the next start — ${error.message}`);
  }

  saveState();
  const on = TRIAL_KINDS.filter(kind => trials[kind]);

  if (on.length) console.log(`[peixairada] on trial, and on here: ${on.join(', ')}`);
}

/** Some switched, by you: kept, and every page and the parts themselves told. */
export function switchTrials(changes) {
  setTrials({ ...trials, ...changes });
  saveState();
  broadcast('trials', trials);
  if ('kinds' in changes) sayLoops();
}
