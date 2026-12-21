// Updates for the plugins from GitHub (2026-12-19; a module of its own since 2026-12-21): what each one's upstream has
// past its commit, looked for along with the board's own check; taken when you say, through the Mac's dialog, only a
// fast-forward, only a tip signed by a key the repo names, where it names any, and only one this board can run: the
// tip's manifests are read before it is offered. And one press back to the commit before.
import { apiWhy, PLUGIN_API } from '../lib/plugin-range.mjs';
import { askMac, commitLine, entryById, rewriteEntry, RUNS_AS_YOU } from './plugin-sources.mjs';
import { commitOf, filesBetween, git, pluginsAt, signedOf } from './plugin-git.mjs';
import { entryId, inTurn, pluginEntries, pluginNews, sayPlugins, syncPlugins } from './plugins.mjs';
import { tildePath } from './setup.mjs';
import { errText } from './update.mjs';

const COMMITS_SAID = 20;

// ---- what a commit would bring ---------------------------------------------------------------------------------------
const NO_CODE = /\.md$|^\.github\/|(?:^|\/)LICENSE$/; // a change to these alone changes no plugin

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

  return { plugins: out, shared: code.some(file => ![...was, ...will].some(plugin => inFolder(plugin)(file))) };
}

/** Why this board could not run what a commit holds, or null: a plugin that loads here now and would not there. One new
 *  in it, or one no board of this API ever ran, holds nothing back. */
function apiHold(was, will) {
  const lost = will.filter(
    plugin => apiWhy(plugin.api) && was.some(other => other.name === plugin.name && !apiWhy(other.api)),
  );

  if (!lost.length) return null;
  const names = named(lost.map(plugin => plugin.name));
  const most = Math.max(...lost.map(plugin => (Number.isInteger(plugin.api) ? plugin.api : 0)));

  if (most <= PLUGIN_API) return `${names} would not load: ${apiWhy(lost[0].api)}`;

  return `needs a newer board: ${names} ask${lost.length === 1 ? 's' : ''} for the plugin API ${most}, this one has ${PLUGIN_API} — update the board first`;
}

/** What moving an entry's clone on to `tip` would bring, and `why` it cannot be taken, or null: a fast-forward alone,
 *  signed where its repo asks, that this board can run. Read from the clone, nothing moved. */
async function weigh(entry, tip) {
  const { clone, commit, path } = entry;

  const ahead = await git(['merge-base', '--is-ancestor', commit, tip], { cwd: clone }).then(
    () => true,
    () => false,
  );

  const [count, log, signed, was, will, files] = await Promise.all([
    git(['rev-list', '--count', `${commit}..${tip}`], { cwd: clone }).then(Number),
    git(['log', `-${COMMITS_SAID}`, '--format=%H%x00%s%x00%cI', `${commit}..${tip}`], { cwd: clone }),
    signedOf(clone, tip, commit), // the list as the commit it is at has it
    pluginsAt(clone, commit, path),
    pluginsAt(clone, tip, path),
    filesBetween(clone, commit, tip),
  ]);

  const under = files.filter(file => !path || file.startsWith(`${path}/`));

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
    why: !ahead
      ? 'its history was rewritten: remove it and install it again'
      : signed && !signed.ok
        ? `its repo names the keys it signs with, and the new tip ${signed.why}`
        : apiHold(was, will),
    signed: signed && { ok: signed.ok, by: signed.by || null },
  };
}

/** Each plugin from GitHub fetched, and what is new past its commit said (weigh). Along with the board's own check, and
 *  when asked. */
export async function checkPlugins() {
  for (const entry of pluginEntries().filter(candidate => candidate.github && candidate.commit)) {
    const at = new Date().toISOString();
    let found;

    try {
      await git(['fetch', '--quiet', '--no-tags', 'origin', entry.ref || 'HEAD'], { cwd: entry.clone });
      const tip = await git(['rev-parse', 'FETCH_HEAD'], { cwd: entry.clone });

      found = tip === entry.commit ? { count: 0 } : await weigh(entry, tip);
    } catch (error) {
      found = { count: 0, error: errText(error) };
    }

    pluginNews.set(entryId(entry), { at, ...found });
  }

  sayPlugins();
}

/** A refusal, thrown: the route's 409. */
const refused = why => Object.assign(new Error(why), { code: 409 });

const dirtyWhy = async entry =>
  (await git(['status', '--porcelain', '--untracked-files=no'], { cwd: entry.clone }))
    ? `its clone has changes of its own (${tildePath(entry.clone)}): nothing moved`
    : null;

/** The clone at another commit, once the Mac's dialog said yes: never over a change made in it, and the clone and the
 *  list together or neither — the entry must be where it was when the Mac was asked, and a list that cannot be written
 *  puts the clone back. */
async function moveTo(entry, to, ask, ok) {
  const id = entryId(entry);
  const dirty = await dirtyWhy(entry);

  if (dirty) return { status: 409, error: dirty };
  const commit = await commitOf(entry.clone, to);
  const signed = await signedOf(entry.clone, to, entry.commit);

  if (signed && !signed.ok) return { status: 409, error: `that commit ${signed.why}` };

  const yes = await askMac(
    [
      ask,
      '',
      `From GitHub, ${entry.github}${entry.path ? `/${entry.path}` : ''}`,
      commitLine(commit, signed),
      '',
      RUNS_AS_YOU,
    ],
    ok,
  );

  if (!yes) return { status: 409, error: 'not moved: the Mac’s dialog said no' };

  const moved = await inTurn(async () => {
    const sameStill = () => {
      const now = entryById(id);

      if (now?.commit === entry.commit && now.clone === entry.clone) return;
      throw refused(`${entry.github} changed in the list while the Mac asked: nothing moved — look for updates again`);
    };

    sameStill();
    const since = await dirtyWhy(entry);

    if (since) throw refused(since);
    await git(['checkout', '--quiet', '--detach', to], { cwd: entry.clone });

    try {
      sameStill(); // the file may have been edited during the checkout
      rewriteEntry(id, now => ({ ...now, commit: commit.sha, prev: entry.commit }));
    } catch (error) {
      await git(['checkout', '--quiet', '--detach', entry.commit], { cwd: entry.clone });
      throw error;
    }

    return { status: 200, body: { id, commit: commit.sha } };
  });

  pluginNews.delete(id);
  await syncPlugins();
  return moved;
}

/** What the last look found past an entry's commit, taken. */
export async function updateEntry(id) {
  const entry = entryById(id);
  const found = pluginNews.get(id);

  if (!entry?.github) return { status: 404, error: 'no such plugin from GitHub in the list' };
  if (!found?.tip || !found.count) return { status: 409, error: 'nothing new — look for updates first' };
  if (found.why) return { status: 409, error: found.why };

  const moved = await moveTo(
    entry,
    found.tip,
    `Update ${entry.github}${entry.path ? `/${entry.path}` : ''} — ${found.count} new commit${found.count === 1 ? '' : 's'}?`,
    'Update',
  );

  if (moved.status === 200) {
    pluginNews.set(id, { count: 0, at: found.at }); // at the tip that look found: up to date, as of it
    sayPlugins();
  }

  return moved;
}

/** Back to the commit it was at before. */
export async function backEntry(id) {
  const entry = entryById(id);

  if (!entry?.github || !entry.prev) return { status: 409, error: 'no commit before to go back to' };
  return moveTo(
    entry,
    entry.prev,
    `Take ${entry.github}${entry.path ? `/${entry.path}` : ''} back to the commit it was at before?`,
    'Go back',
  );
}
