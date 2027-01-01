// Updates for the plugins from GitHub (2026-12-19; a module of its own since 2026-12-21): what each one's upstream has
// past its commit, looked for along with the board's own check; taken when you say, only a fast-forward, only a tip
// signed by a key its repo named when you last said yes to its keys, and only one this board can run: the tip's manifests
// are read before it is offered. **One press takes a signed one** (2026-12-21): the yes you gave the Mac was to the source
// and its keys, and the key vouches for each commit since. The Mac asks again where that yes does not reach (asksOf): a
// repo that names no keys, a tip that changes them, and going back to the commit before — which holds the one it left.
import { COMPUTER } from '../lib/platform.mjs';
import { apiWhy, PLUGIN_API } from '../lib/plugin-range.mjs';
import { askMac, commitLine, entryById, rewriteEntry, RUNS_AS_YOU } from './plugin-sources.mjs';
import { commitOf, filesBetween, git, keysAt, keysChange, pluginsAt } from './plugin-git.mjs';
import { entryId, inTurn, newsOf, noteNews, pluginEntries, runsOn, sayPlugins, syncPlugins } from './plugins.mjs';
import { runOnOver } from './plugin-reach.mjs';
import { tildePath } from './setup.mjs';
import { pluginNews, saveState } from './state.mjs';
import { errText, signedIn } from './update.mjs';

const COMMITS_SAID = 20;

/** @typedef {import('./plugins.mjs').PluginEntry} Entry */

// ---- what a commit would bring ---------------------------------------------------------------------------------------
const NO_CODE = /\.md$|^\.github\/|(?:^|\/)LICENSE$/; // a change to these alone changes no plugin
const BESIDE = /(?:^|\/)(?:scenarios?|tests?|docs?|examples?)\//; // …nor to what a repo keeps beside its plugins to try them

const named = names =>
  names.length > 3
    ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
    : names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** What each plugin becomes from one commit to the other: [{name, from, to, how}], `how` changed, new or gone, the two its
 *  versions; and `shared`, code beside their folders changed, which any of them may use. */
function changesOf(was, will, files) {
  const code = files.filter(file => !NO_CODE.test(file));
  const inFolder = plugin => file => file.startsWith(plugin.folder);
  const out = [];

  for (const plugin of will) {
    const before = was.find(other => other.name === plugin.name);

    if (!before) out.push({ name: plugin.name, from: null, to: plugin.version, how: 'new' });
    else if (before.folder !== plugin.folder || code.some(inFolder(plugin))) {
      out.push({ name: plugin.name, from: before.version, to: plugin.version, how: 'changed' });
    }
  }

  for (const plugin of was) {
    if (will.some(other => other.name === plugin.name)) continue;
    out.push({ name: plugin.name, from: plugin.version, to: null, how: 'gone' });
  }

  const beside = code.filter(file => !BESIDE.test(file) && ![...was, ...will].some(plugin => inFolder(plugin)(file)));

  return { plugins: out, shared: beside.length > 0 };
}

/** Why this board could not run what a commit holds, {why, board}, `board` when a newer one could; {} when it can: a plugin that loads here now and would not there. One new
 *  in it, one no board of this API ever ran or one you switched off (`without`) holds nothing back. */
function apiHold(was, will, without = []) {
  const lost = will.filter(
    plugin =>
      apiWhy(plugin.api) &&
      !without.includes(plugin.name) &&
      was.some(other => other.name === plugin.name && !apiWhy(other.api)),
  );

  if (!lost.length) return {};
  const names = named(lost.map(plugin => plugin.name));
  const most = Math.max(...lost.map(plugin => (Number.isInteger(plugin.api) ? plugin.api : 0)));

  if (most <= PLUGIN_API) return { why: `${names} would not load: ${apiWhy(lost[0].api)}` };

  return {
    board: true,
    why: `needs a newer board: ${names} ask${lost.length === 1 ? 's' : ''} for the plugin API ${most}, this one has ${PLUGIN_API} — update the board first`,
  };
}

// The keys an entry's updates are held to are pinned (2026-12-21): `entry.keys`, the commit whose list was last taken with
// your yes — the installed one's, for an entry from before the pin that names any. They were whatever the installed
// commit had, and a signed commit that dropped the list, or a git that failed as it was read, left every later one free
// of a signature. A tip that changes the list is as signed as any, and still asks you, naming the keys.
const PIN_REF = 'refs/board/keys'; // the pinned commit kept from git's own clearing, going back having left it

/** The commit whose keys this entry's updates must be signed by, and those keys: {at, keys}, `keys` null for a repo that
 *  never named any. */
async function pinOf(entry) {
  const at = entry.keys || entry.commit;
  const keys = await keysAt(entry.clone, at);

  if (!keys && entry.keys) throw refused('the keys its updates are held to are not there any more: install it again');
  return { at, keys };
}

const NAMES_NONE = 'its repo names no keys to sign with';

/** Why the Mac asks before a tip is taken, or null: nobody vouches for it, or the keys that vouch for the next change. */
const asksOf = (signed, change) =>
  !signed ? NAMES_NONE : change ? 'the keys its updates are signed with change' : null;

/** The plugins that run on over a move of an entry's clone, by name. Not known, none: they all start again. */
const staysOver = (entry, to, was, will, files) =>
  runOnOver(entry.clone, { to, was, will, files, top: entry.path ? `${entry.path}/` : '' }).catch(error => {
    console.error(`[peixairada] plugins: what ${entry.github} shares was not read: ${errText(error)}`);
    return [];
  });

/** What moving an entry's clone on to `tip` would bring, and `why` it cannot be taken, or null: a fast-forward alone,
 *  signed where its repo asks, that this board can run. Read from the clone, nothing moved. */
async function weigh(entry, tip) {
  const { clone, commit, path } = entry;

  const ahead = await git(['merge-base', '--is-ancestor', commit, tip], { cwd: clone }).then(
    () => true,
    () => false,
  );

  const pin = await pinOf(entry);

  const [count, log, signed, keys, was, will, files] = await Promise.all([
    git(['rev-list', '--count', `${commit}..${tip}`], { cwd: clone }).then(Number),
    git(['log', `-${COMMITS_SAID}`, '--format=%H%x00%s%x00%cI', `${commit}..${tip}`], { cwd: clone }),
    pin.keys && signedIn(clone, tip, pin.at),
    keysAt(clone, tip),
    pluginsAt(clone, commit, path),
    pluginsAt(clone, tip, path),
    filesBetween(clone, commit, tip),
  ]);

  const change = keysChange(pin.keys, keys);
  const hold = apiHold(was, will, entry.without);
  const under = files.filter(file => !path || file.startsWith(`${path}/`));
  const stay = await staysOver(entry, tip, was, will, under);

  return {
    count,
    tip,
    commits: log
      .split('\n')
      .filter(Boolean)
      .map(line => {
        const [sha, subject, at] = line.split('\0');

        return { sha, subject, at };
      }),
    ...changesOf(was, will, under),
    stay, // the plugins it leaves running
    why: !ahead
      ? 'its history was rewritten: remove it and install it again'
      : signed && !signed.ok
        ? `its repo names the keys it signs with, and the new tip ${signed.why}`
        : hold.why || null,
    board: !!hold.board,
    signed: signed && { ok: signed.ok, by: signed.by || null },
    asks: asksOf(signed, change),
    held: tip === entry.held, // the one you went back from: there to be taken again, by you alone
    keys: change,
  };
}

/** One entry's upstream fetched and weighed. A look that cannot reach it keeps what the last one found, which is here
 *  already; one that cannot weigh what it fetched keeps nothing of it; and one the entry moved under says nothing: the
 *  move has said where it is. */
async function lookPast(entry) {
  const at = new Date().toISOString();
  const { took, ...known } = newsOf(entry) || { count: 0 };

  const note = news => {
    if (entryById(entryId(entry))?.commit === entry.commit) noteNews(entry, news);
  };

  try {
    await git(['fetch', '--quiet', '--no-tags', 'origin', entry.ref || 'HEAD'], { cwd: entry.clone });
  } catch (error) {
    return note({ ...known, took, error: errText(error) });
  }

  try {
    const tip = await git(['rev-parse', 'FETCH_HEAD'], { cwd: entry.clone });

    note({ at, took, ...(tip === entry.commit ? { count: 0 } : await weigh(entry, tip)) });
  } catch (error) {
    note({ at, took, count: 0, error: errText(error) });
  }
}

let looking = null; // the look under way: another asked for meanwhile is that one

async function lookAll() {
  const listed = pluginEntries();

  for (const entry of listed.filter(candidate => candidate.github && candidate.commit)) await lookPast(entry);
  for (const id of Object.keys(pluginNews)) if (!listed.some(entry => entryId(entry) === id)) delete pluginNews[id];
  saveState();
  sayPlugins();
}

/** Each plugin from GitHub fetched, and what is new past its commit said (weigh). Along with the board's own check, soon
 *  after a start, and when asked. */
export function checkPlugins() {
  looking ||= lookAll().finally(() => {
    looking = null;
  });

  return looking;
}

/** A refusal, thrown: the route's 409. */
const refused = why => Object.assign(new Error(why), { code: 409 });

const dirtyWhy = async entry =>
  (await git(['status', '--porcelain', '--untracked-files=no'], { cwd: entry.clone }))
    ? `its clone has changes of its own (${tildePath(entry.clone)}): nothing moved`
    : null;

const sourceOf = entry => `${entry.github}${entry.path ? `/${entry.path}` : ''}`;

/** The keys' change, as the Mac's dialog says it: a line each. */
const keyLines = change =>
  change
    ? [
        '',
        change.none
          ? 'It takes away the list of keys its updates must be signed with: after it, whoever can push to the repo can bring you code.'
          : change.first
            ? 'It names the keys its updates must be signed with from here on:'
            : 'It changes the keys its updates must be signed with:',
        ...change.added.map(key => `+ ${key}`),
        ...change.gone.map(key => `− ${key}`),
      ]
    : [];

/** The clone at another commit and the list with it, together or neither: never over a change made in the clone; the
 *  entry where it was when the Mac was asked, `check` passed again just before the files move; and a list that cannot
 *  be written puts the clone back.
 *  @param {Entry} entry
 *  @param {string} to
 *  @param {() => Promise<void>} check throws what stands in the way
 *  @param {(now: Entry) => Entry} change the entry as it is then, at the other commit
 *  @param {object | null} news what is known past that commit, said with it
 *  @param {string[]} stay the plugins that run on, their files as they were */
async function moveTo(entry, to, check, change, news, stay) {
  const id = entryId(entry);

  await inTurn(async () => {
    const sameStill = () => {
      const now = entryById(id);

      if (now?.commit === entry.commit && now.clone === entry.clone) return;
      throw refused(`${entry.github} changed in the list meanwhile: nothing moved — look for updates again`);
    };

    sameStill();
    await check();
    const { keys } = change(entry);

    if (keys) await git(['update-ref', PIN_REF, keys], { cwd: entry.clone });
    await git(['checkout', '--quiet', '--detach', to], { cwd: entry.clone });

    try {
      sameStill(); // the file may have been edited during the checkout
      rewriteEntry(id, now => ({ ...change(now), commit: to }));
      runsOn(entry, to, stay);
    } catch (error) {
      await git(['checkout', '--quiet', '--detach', entry.commit], { cwd: entry.clone });
      throw error;
    }
  });

  if (news) noteNews({ ...entry, commit: to }, news);
  else delete pluginNews[id];
  saveState();
  await syncPlugins();
  return { status: 200, body: { id, commit: to } };
}

/** What stands in the way of a clone's files moving, thrown. */
async function clean(entry) {
  const dirty = await dirtyWhy(entry);

  if (dirty) throw refused(dirty);
}

/** What the last look found past an entry's commit, taken: weighed again now, and again as the files move.
 *  @param {string} id
 *  @param {null | (() => Promise<string | null>)} busy by itself (plugin-auto.mjs): why not now, asked last of all —
 *    and then never what the Mac asks about */
export async function updateEntry(id, busy = null) {
  const entry = entryById(id);
  const found = entry && newsOf(entry);

  if (!entry?.github) return { status: 404, error: 'no such plugin from GitHub in the list' };
  if (!found?.tip || !found.count) return { status: 409, error: 'nothing new — look for updates first' };
  await clean(entry);
  const tip = await weigh(entry, found.tip);

  if (tip.why) return { status: 409, error: tip.why };
  if (busy && tip.asks) return { status: 409, error: `the ${COMPUTER} asks first: ${tip.asks}` };

  const yes =
    !tip.asks ||
    (await askMac(
      [
        `Update ${sourceOf(entry)} — ${tip.count} new commit${tip.count === 1 ? '' : 's'}?`,
        '',
        `From GitHub, ${sourceOf(entry)}`,
        commitLine(await commitOf(entry.clone, tip.tip), tip.signed),
        ...keyLines(tip.keys),
        '',
        RUNS_AS_YOU,
      ],
      'Update',
    ));

  if (!yes) return { status: 409, error: `not moved: the ${COMPUTER}’s dialog said no` };

  const again = async () => {
    await clean(entry);
    const now = await weigh(entry, tip.tip);

    if (now.why) throw refused(now.why);

    // immutable commits weighed twice: another answer is an entry read anew, not one to go on with
    if (now.asks !== tip.asks || JSON.stringify(now.keys) !== JSON.stringify(tip.keys)) {
      throw refused('its keys are not what they were when it was looked at: look for updates again');
    }

    const why = await busy?.();

    if (why) throw refused(why);
  };

  const named = tip.keys ? !tip.keys.none : !!tip.signed; // whether the tip has a list to pin

  // at the tip that look found: up to date, as of it, and what it took said
  const news = {
    count: 0,
    at: found.at,
    took: { at: new Date().toISOString(), auto: !!busy, plugins: tip.plugins, shared: tip.shared },
  };

  return moveTo(
    entry,
    tip.tip,
    again,
    ({ keys, held, ...now }) => ({ ...now, prev: entry.commit, ...(named ? { keys: tip.tip } : {}) }),
    news,
    tip.stay,
  );
}

/** Back to the commit it was at before, through the Mac's dialog: one that ran here, so its signature is said and not
 *  asked for — a repo that has named its keys since would never go back past it. The keys its updates are held to stay, and the
 *  commit it left is `held`: news still, never taken by itself. */
export async function backEntry(id) {
  const entry = entryById(id);

  if (!entry?.github || !entry.prev) return { status: 409, error: 'no commit before to go back to' };
  await clean(entry);
  const { clone, commit, path, prev } = entry;

  await git(['merge-base', '--is-ancestor', prev, commit], { cwd: clone }).catch(() => {
    throw refused(`${prev.slice(0, 7)} is not a commit before the one it is at: nothing moved`);
  });

  const pin = await pinOf(entry);

  const [was, will, files] = await Promise.all([
    pluginsAt(clone, commit, path),
    pluginsAt(clone, prev, path),
    filesBetween(clone, commit, prev),
  ]);

  const stay = await staysOver(entry, prev, was, will, files);

  const yes = await askMac(
    [
      `Take ${sourceOf(entry)} back to the commit it was at before?`,
      '',
      `From GitHub, ${sourceOf(entry)}`,
      commitLine(await commitOf(clone, prev), pin.keys && (await signedIn(clone, prev, pin.at))),
      '',
      RUNS_AS_YOU,
    ],
    'Go back',
  );

  if (!yes) return { status: 409, error: `not moved: the ${COMPUTER}’s dialog said no` };

  return moveTo(
    entry,
    prev,
    () => clean(entry),
    ({ prev: gone, ...now }) => ({ ...now, held: commit, ...(pin.keys ? { keys: pin.at } : {}) }),
    null,
    stay,
  );
}
