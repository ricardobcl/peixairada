// Updates for the plugins from GitHub (2026-12-19; a module of its own since 2026-12-21): what each one's upstream has
// past its commit, looked for along with the board's own check; taken when you say, through the Mac's dialog, only a
// fast-forward, and only a tip signed by a key the repo names, where it names any; and one press back to the commit
// before.
import { askMac, commitLine, entryById, rewriteEntry, RUNS_AS_YOU } from './plugin-sources.mjs';
import { commitOf, git, signedOf } from './plugin-git.mjs';
import { entryId, inTurn, pluginEntries, pluginNews, sayPlugins, syncPlugins } from './plugins.mjs';
import { tildePath } from './setup.mjs';
import { errText } from './update.mjs';

const COMMITS_SAID = 20;

/** Each plugin from GitHub fetched, and what is new past its commit said: how many, their subjects, whether it can be
 *  taken (a fast-forward, signed where its repo asks). Along with the board's own check, and when asked. */
export async function checkPlugins() {
  for (const entry of pluginEntries().filter(candidate => candidate.github && candidate.commit)) {
    const id = entryId(entry);

    try {
      await git(['fetch', '--quiet', '--no-tags', 'origin', entry.ref || 'HEAD'], { cwd: entry.clone });
      const tip = await git(['rev-parse', 'FETCH_HEAD'], { cwd: entry.clone });

      if (tip === entry.commit) {
        pluginNews.set(id, { count: 0, at: new Date().toISOString() });
        continue;
      }

      const ahead = await git(['merge-base', '--is-ancestor', entry.commit, tip], { cwd: entry.clone }).then(
        () => true,
        () => false,
      );

      const log = await git(['log', `-${COMMITS_SAID}`, '--format=%H%x00%s%x00%cI', `${entry.commit}..${tip}`], {
        cwd: entry.clone,
      });

      const count = Number(await git(['rev-list', '--count', `${entry.commit}..${tip}`], { cwd: entry.clone }));
      const signed = await signedOf(entry.clone, tip, entry.commit); // the list as the commit it is at has it

      pluginNews.set(id, {
        count,
        tip,
        at: new Date().toISOString(),
        commits: log
          .split('\n')
          .filter(Boolean)
          .map(line => {
            const [sha, subject, at] = line.split('\0');

            return { sha, subject, at };
          }),
        why: !ahead
          ? 'its history was rewritten: remove it and install it again'
          : signed && !signed.ok
            ? `its repo names the keys it signs with, and the new tip ${signed.why}`
            : null,
        signed: signed && { ok: signed.ok, by: signed.by || null },
      });
    } catch (error) {
      pluginNews.set(id, { count: 0, at: new Date().toISOString(), error: errText(error) });
    }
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
