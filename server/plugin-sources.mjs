// Where a plugin comes from (2026-12-19): Settings › Plugins installs one from GitHub — a public repo or, through your
// gh login, a private one: owner/repo, a folder in it (owner/repo/path), a branch or tag (@ref) — cloned into the state
// folder (plugin-repos/) at a commit; or from a folder on this Mac, used where it is, never copied. Look reads what a
// source holds (its plugins, its commit) without loading anything. **Nothing is loaded and the setup's list is not
// written until the Mac's own dialog says yes** (askMac: osascript's, outside the page, as the key's ticket is), naming
// the source and the commit and saying it runs as you: a script in the page can never load code by itself. One from
// GitHub is looked at for updates along with the board's own check (checkPlugins), taken when you say, through the same
// dialog; a repo that names keys (`.github/allowed_signers`) gives only a tip signed by one, checked as the board's own
// updates are (signedIn), and never over a change made in its clone. The commit before is kept: one press goes back.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileP, STATE_FILE } from './env.mjs';
import { findBin } from './bins.mjs';
import { privateDir } from './key.mjs';
import {
  entryId,
  inTurn,
  PLUGINS_MAX,
  pluginEntries,
  pluginFolders,
  readManifest,
  sayPlugins,
  setAsking,
  setPluginNews,
  syncPlugins,
} from './plugins.mjs';
import { expandHome, saveConfig, setup, tildePath } from './setup.mjs';
import { errText, signedIn, updateEnv } from './update.mjs';

const GITHUB = (process.env.PLUGIN_GITHUB || 'https://github.com').replace(/\/+$/, ''); // a test's: a folder of bare repos
const REPOS_DIR = join(dirname(STATE_FILE), 'plugin-repos');
const LOOK_MS = 15 * 60_000; // a look's clone, kept for its install
const ASK_S = 180; // the Mac's dialog, given up on
const COMMITS_SAID = 20;
const SIGNERS = '.github/allowed_signers';

// ---- a source, as typed --------------------------------------------------------------------------------------------
const PART = /^(?!\.\.?$)[\w.-]{1,100}$/;
const REF = /^(?!-)(?!.*\.\.)[\w./-]{1,100}$/;

/** What was typed into Settings › Plugins: a folder (`/…` or `~/…`) or a GitHub repo — owner/repo[/path][@ref], its
 *  address on github.com (…/tree/<ref>/<path> too) or its ssh one. */
export function parseSource(text) {
  const typed = String(text || '').trim();

  if (!typed) return { error: 'a GitHub repo (owner/repo) or a folder (~/…)' };
  if (/^[~/]/.test(typed)) return { kind: 'folder', dir: resolve(expandHome(typed)) };
  let rest = typed.replace(/^git@github\.com:/, '').replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//, '');
  let ref = null;

  const tree = /^([^/]+\/[^/]+)\/tree\/([^/]+)(?:\/(.*))?$/.exec(rest);

  if (tree) rest = `${tree[1]}${tree[3] ? `/${tree[3]}` : ''}@${tree[2]}`;
  const at = rest.lastIndexOf('@');

  if (at > 0) {
    ref = rest.slice(at + 1);
    rest = rest.slice(0, at);
  }

  const parts = rest
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')
    .split('/');

  if (parts.length < 2 || !parts.every(part => PART.test(part)) || (ref !== null && !REF.test(ref))) {
    return { error: `“${typed}” is no GitHub repo (owner/repo) nor a folder (~/…)` };
  }

  const [owner, repo, ...path] = parts;

  return { kind: 'github', repo: `${owner}/${repo.replace(/\.git$/, '')}`, path: path.join('/') || null, ref };
}

// ---- git, with your gh login for a private repo --------------------------------------------------------------------
function git(args, { cwd = null, timeout = 120_000 } = {}) {
  const bin = findBin('git', 'a plugin cannot come from GitHub');

  if (!bin) return Promise.reject(new Error('git is not installed'));
  const gh = findBin('gh', 'a private repo is cloned with your gh login');

  // gh's login answers git's ask for a password — the clone's alone, never the global config
  const auth = gh
    ? ['-c', 'credential.helper=', '-c', `credential.helper=!${JSON.stringify(gh)} auth git-credential`]
    : [];

  return execFileP(bin, [...auth, ...(cwd ? ['-C', cwd] : []), ...args], {
    env: updateEnv(),
    timeout,
    maxBuffer: 8 << 20,
  }).then(result => result.stdout.trim());
}

/** A commit of a clone: its sha, subject and date. */
async function commitOf(clone, ref = 'HEAD') {
  const [sha, subject, at] = (await git(['log', '-1', '--format=%H%x00%s%x00%cI', ref], { cwd: clone })).split('\0');

  return { sha, subject, at };
}

/** Whether the commit asks to be signed — its repo names keys — and by whom it is: null where it does not ask. */
async function signedOf(clone, sha, listAt) {
  const named = await git(['cat-file', '-e', `${listAt}:${SIGNERS}`], { cwd: clone }).then(
    () => true,
    () => false,
  );

  return named ? signedIn(clone, sha, listAt) : null;
}

// ---- look: what a source holds, nothing loaded ----------------------------------------------------------------------
const looks = new Map(); // id → what was found, and the clone it waits in

function lookGone(id) {
  const look = looks.get(id);

  if (!look) return;
  looks.delete(id);
  clearTimeout(look.timer);
  if (look.staged) rmSync(look.staged, { recursive: true, force: true });
}

/** The plugins in a folder, each read as the loader would: its name, version, words, what it runs, or why not. */
const foldersSaid = dir =>
  pluginFolders(dir).map(folder => {
    if (folder.error) return { dir: tildePath(folder.dir), error: folder.error };

    try {
      const manifest = readManifest(folder.dir);

      return {
        dir: tildePath(folder.dir),
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        parts: ['server', 'page', 'css'].filter(part => manifest[part]),
      };
    } catch (error) {
      return { dir: tildePath(folder.dir), ...(error.manifest || {}), error: error.message };
    }
  });

/** What a source holds: a GitHub one cloned aside, at its ref's tip, and read; a folder read where it is. */
export async function lookAt(text) {
  const source = parseSource(text);

  if (source.error) return { error: source.error };
  const id = randomBytes(9).toString('base64url');
  const look = { id, source, at: Date.now(), staged: null, commit: null, signed: null, ref: source.ref, timer: null };

  if (source.kind === 'folder') {
    let st;

    try {
      st = statSync(source.dir);
    } catch {
      return { error: `${tildePath(source.dir)} is not there` };
    }

    if (!st.isDirectory()) return { error: `${tildePath(source.dir)} is not a folder` };
    look.dir = source.dir;
  } else {
    privateDir(REPOS_DIR);
    mkdirSync(join(REPOS_DIR, '.looks'), { recursive: true, mode: 0o700 });
    look.staged = join(REPOS_DIR, '.looks', id);

    try {
      await git([
        'clone',
        '--quiet',
        '--no-tags',
        ...(source.ref ? ['--branch', source.ref] : []),
        '--',
        `${GITHUB}/${source.repo}.git`,
        look.staged,
      ]);

      look.ref ||= await git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: look.staged });
      await git(['checkout', '--quiet', '--detach'], { cwd: look.staged });
      look.commit = await commitOf(look.staged);
      look.signed = await signedOf(look.staged, look.commit.sha, look.commit.sha);
    } catch (error) {
      rmSync(look.staged, { recursive: true, force: true });

      return {
        error: `${source.repo}${source.ref ? `@${source.ref}` : ''}: ${errText(error)}${/not found|could not read|Authentication/i.test(errText(error)) ? ' — a private repo wants your gh login (gh auth login)' : ''}`,
      };
    }

    look.dir = source.path ? join(look.staged, source.path) : look.staged;

    if (!existsSync(look.dir)) {
      rmSync(look.staged, { recursive: true, force: true });
      return { error: `${source.repo} has no ${source.path}` };
    }
  }

  look.plugins = foldersSaid(look.dir);
  look.timer = setTimeout(() => lookGone(id), LOOK_MS);
  look.timer.unref();
  looks.set(id, look);
  return { look: lookSaid(look) };
}

const sourceSaid = look =>
  look.source.kind === 'folder'
    ? tildePath(look.source.dir)
    : `${look.source.repo}${look.source.path ? `/${look.source.path}` : ''}${look.ref ? `@${look.ref}` : ''}`;

const lookSaid = look => ({
  id: look.id,
  kind: look.source.kind,
  source: sourceSaid(look),
  commit: look.commit,
  signed: look.signed && { ok: look.signed.ok, by: look.signed.by || null, why: look.signed.why || null },
  plugins: look.plugins,
  installable: installWhy(look) === null,
  why: installWhy(look),
});

const idOfLook = look =>
  look.source.kind === 'folder'
    ? look.source.dir
    : `gh:${look.source.repo}${look.source.path ? `/${look.source.path}` : ''}`;

/** Why a look cannot be installed, or null. */
function installWhy(look) {
  if (!look.plugins.some(plugin => !plugin.error)) return 'nothing in it loads';

  if (look.signed && !look.signed.ok) {
    return `its repo names the keys it signs with, and this commit ${look.signed.why}`;
  }

  if (pluginEntries().some(entry => entryId(entry) === idOfLook(look))) return 'already installed';
  if (pluginEntries().length >= PLUGINS_MAX) return `${PLUGINS_MAX} plugins at most`;
  return null;
}

// ---- the Mac's own dialog -------------------------------------------------------------------------------------------
let askingNow = false;

/** An AppleScript string. */
const asText = text =>
  `"${String(text)
    .replace(/[\\"]/g, '\\$&')
    .replace(/[\u0000-\u001f]/g, ' ')}"`;

/** The Mac's dialog, outside the page: true when its `ok` button was pressed; Cancel, or nobody there for ASK_S, no. */
export async function askMac(lines, ok) {
  if (askingNow) {
    throw Object.assign(new Error('the Mac is asking about a plugin already — answer it first'), { code: 409 });
  }

  const bin = findBin('osascript', 'a plugin cannot be installed from Settings');

  if (!bin) throw new Error('no osascript on this Mac');
  askingNow = true;
  setAsking(lines[0]);
  sayPlugins();

  const script = [
    'activate',
    `set answer to display dialog ${lines.map(asText).join(' & return & ')} with title "peixAIrada" buttons {"Cancel", ${asText(ok)}} default button "Cancel" cancel button "Cancel" with icon caution giving up after ${ASK_S}`,
    'if gave up of answer then return ""',
    'return button returned of answer',
  ].join('\n');

  try {
    const said = await new Promise((done, fail) => {
      const child = execFile(bin, ['-'], { timeout: (ASK_S + 30) * 1000 }, (error, stdout, stderr) => {
        if (!error) return done(String(stdout).trim());
        if (/-128/.test(String(stderr))) return done(''); // Cancel
        fail(error);
      });

      child.stdin.on('error', () => {}); // its end is the callback's to say
      child.stdin.end(`${script}\n`);
    });

    return said === ok;
  } finally {
    askingNow = false;
    setAsking(null);
    sayPlugins();
  }
}

const RUNS_AS_YOU = 'It runs as you, with your files and your logins: install it only from a source you trust.';

const commitLine = (commit, signed) =>
  commit
    ? `Commit ${commit.sha.slice(0, 7)} — ${commit.subject} (${commit.at.slice(0, 10)})${signed ? (signed.ok ? `, signed by ${signed.by}` : '') : ', not signed'}`
    : null;

// ---- the list: written once the Mac said yes ------------------------------------------------------------------------
// Every change of the list has its turn (inTurn, server/plugins.mjs) and is made to the entry as it is then, found by
// its id: the Mac's dialog may be up for minutes, and a switch pressed or the file edited meanwhile makes another object
// of the same entry (2026-12-21: an update was lost that way, its clone moved and the list still on the commit before).
const entryById = id => pluginEntries().find(entry => entryId(entry) === id) || null;

/** The list written — or a throw, the list as it was. At once: nothing else is done between its read and its write. */
function writeList(entries) {
  const was = setup.plugins;

  setup.plugins = entries;
  const failed = saveConfig({ plugins: true });

  if (!failed) return;
  setup.plugins = was;
  throw new Error(`the setup file was not written: ${failed}`);
}

/** The entry `id` changed to what `change` makes of it, as it is now; null where it is no longer in the list. */
function rewriteEntry(id, change) {
  const entry = entryById(id);

  if (!entry) return null;
  const next = change(entry);

  writeList(pluginEntries().map(other => (other === entry ? next : other)));
  return next;
}

/** A clone's own folder under plugin-repos/: owner-repo, or owner-repo-2… when that one is taken. */
function cloneDir(repo) {
  const base = join(REPOS_DIR, repo.replace('/', '-'));
  let dir = base;

  for (let more = 2; existsSync(dir); more++) dir = `${base}-${more}`;
  return dir;
}

/** A look installed, once the Mac's dialog said yes: a clone moved to its own folder, the entry added, the plugins
 *  started. */
export async function installLook(id) {
  const look = looks.get(id);

  if (!look) return { status: 410, error: 'that look is over — look again' };
  const why = installWhy(look);

  if (why) return { status: 409, error: why };
  const names = look.plugins.filter(plugin => !plugin.error).map(plugin => plugin.name);

  const yes = await askMac(
    [
      `Install ${names.length > 1 ? `the plugins ${names.join(', ')}` : `the plugin ${names[0]}`} on the board?`,
      '',
      `From ${look.source.kind === 'folder' ? 'the folder' : 'GitHub,'} ${sourceSaid(look)}`,
      ...(look.commit ? [commitLine(look.commit, look.signed)] : []),
      '',
      RUNS_AS_YOU,
    ],
    'Install',
  );

  if (!yes) return { status: 409, error: 'not installed: the Mac’s dialog said no' };

  const done = await inTurn(() => {
    if (!looks.has(id)) return { status: 410, error: 'that look is over — look again' };
    if (installWhy(look)) return { status: 409, error: installWhy(look) };

    /** @type {import('./plugins.mjs').PluginEntry} */
    const entry =
      look.source.kind === 'folder' ? { dir: look.source.dir } : clonedEntry(look, cloneDir(look.source.repo));

    if (entry.clone) renameSync(look.staged, entry.clone);

    try {
      writeList([...pluginEntries(), entry]);
    } catch (error) {
      if (entry.clone) renameSync(entry.clone, look.staged); // the look as it was, to be installed again
      throw error;
    }

    look.staged = null;
    lookGone(id);
    return { status: 200, body: { installed: entryId(entry) } };
  });

  if (done.status === 200) await syncPlugins();
  return done;
}

const clonedEntry = (look, clone) => ({
  dir: look.source.path ? join(clone, look.source.path) : clone,
  github: look.source.repo,
  clone,
  ...(look.source.path ? { path: look.source.path } : {}),
  ref: look.ref,
  commit: look.commit.sha,
});

/** An entry's switch: on or off, watched or not — no dialog: nothing new runs that was not said yes to. */
export async function setEntry(id, { on, watch }) {
  const next = await inTurn(() =>
    rewriteEntry(id, entry => {
      const changed = { ...entry };

      if (typeof on === 'boolean') {
        if (on) delete changed.off;
        else changed.off = true;
      }

      if (typeof watch === 'boolean' && !entry.github) {
        if (watch) changed.watch = true;
        else delete changed.watch;
      }

      return changed;
    }),
  );

  if (!next) return { status: 404, error: 'no such plugin in the list' };
  await syncPlugins();
  return { status: 200, body: { id } };
}

/** An entry taken off the list, and its clone gone with it: a folder of yours stays where it is. */
export async function removeEntry(id) {
  const gone = await inTurn(() => {
    const entry = entryById(id);

    if (entry) writeList(pluginEntries().filter(other => other !== entry));
    return entry;
  });

  if (!gone) return { status: 404, error: 'no such plugin in the list' };
  news.delete(id);
  await syncPlugins(); // its processes ended before their folder goes
  if (gone.clone && dirname(gone.clone) === REPOS_DIR) rmSync(gone.clone, { recursive: true, force: true });
  return { status: 200, body: { removed: id } };
}

// ---- updates --------------------------------------------------------------------------------------------------------
const news = new Map(); // an entry → what its upstream has past it

/** Each plugin from GitHub fetched, and what is new past its commit said: how many, their subjects, whether it can be
 *  taken (a fast-forward, signed where its repo asks). Along with the board's own check, and when asked. */
export async function checkPlugins() {
  for (const entry of pluginEntries().filter(candidate => candidate.github && candidate.commit)) {
    const id = entryId(entry);

    try {
      await git(['fetch', '--quiet', '--no-tags', 'origin', entry.ref || 'HEAD'], { cwd: entry.clone });
      const tip = await git(['rev-parse', 'FETCH_HEAD'], { cwd: entry.clone });

      if (tip === entry.commit) {
        news.set(id, { count: 0, at: new Date().toISOString() });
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

      news.set(id, {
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
      news.set(id, { count: 0, at: new Date().toISOString(), error: errText(error) });
    }
  }

  setPluginNews(news);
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

  news.delete(id);
  await syncPlugins();
  return moved;
}

/** What the last look found past an entry's commit, taken. */
export async function updateEntry(id) {
  const entry = entryById(id);
  const found = news.get(id);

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
    news.set(id, { count: 0, at: found.at }); // at the tip that look found: up to date, as of it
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
