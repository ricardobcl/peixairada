// A made-up GitHub for the PRs place (2026-12-22): an org's PRs from every side of it, as the fake gh answers them, for its
// scenarios and tests. No chat holds any of them, but the one `chat` names. Stand-in names throughout.
//   yours to do    widgets#61 yours, mara asked for changes in two comments · alpha#40 yours, a check fails ·
//                  widgets#72 joel asked you · bravo#18 priya pushed after you approved · alpha#44 yours, approved, green
//   someone else's widgets#65 yours, kenji is asked · bravo#21 tomas asked you, its checks fail · widgets#58 joel's,
//                  after your comments · alpha#47 a draft of yours
//   folded         alpha#12 asked a month ago · bravo#3 yours, approved six weeks ago
//   your teams'    widgets#80, widgets#81, bravo#25
// `prDesk()` writes the file and hands back `env` for the server, `write(change)` — GitHub moving —, `posted()` what the
// board did on it, and `head(key)`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

export const prUrl = key => `https://github.com/${key.replace('#', '/pull/')}`;

const face = (login, fill) => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="${fill}"/></svg>`)}`,
});

const FACES = {
  me: face('me', '#c96442'),
  mara: face('mara', '#d14d72'),
  joel: face('joel', '#2e9e6a'),
  priya: face('priya', '#8a5cf6'),
  kenji: face('kenji', '#e5892a'),
  tomas: face('tomas', '#3b82c4'),
};

const oid = seed => seed.padEnd(40, '0').slice(0, 40);
const patch = (path, hunk) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${hunk}\n`;

const RETRY = patch(
  'src/retry.js',
  `@@ -8,9 +8,14 @@ export const LIMIT = 5;
 
 /** Runs \`job\`, again when it fails, up to LIMIT times. */
 export async function retry(job) {
-  for (let turn = 0; turn < LIMIT; turn++) {
+  for (let turn = 0; turn <= LIMIT; turn++) {
     try {
       return await job();
-    } catch {
-      await sleep(200);
+    } catch (error) {
+      const wait = 200 * 2 ** turn;
+
+      log(error);
+      await sleep(wait);
     }
   }
 }`,
);

const RETRY_TEST = patch(
  'test/retry.test.js',
  `@@ -1,5 +1,11 @@
 import { retry } from '../src/retry.js';
 
 test('gives up after the limit', async () => {
   await rejects(retry(fails));
 });
+
+test('waits twice as long each time', async () => {
+  await rejects(retry(fails));
+
+  equal(waits, [200, 400, 800, 1600, 3200]);
+});`,
);

const PAGES = patch(
  'src/pages.js',
  `@@ -20,6 +20,7 @@ export function pages(list, size = 20) {
   const out = [];
 
   for (let start = 0; start < list.length; start += size) {
+    if (size < 1) break;
     out.push(list.slice(start, start + size));
   }`,
);

const PAGES_SINCE = `@@ -20,7 +20,7 @@ export function pages(list, size = 20) {
   const out = [];
 
   for (let start = 0; start < list.length; start += size) {
-    if (size <= 0) break;
+    if (size < 1) break;
     out.push(list.slice(start, start + size));
   }`;

const LOG = `2026-01-05T10:00:01.0000000Z ##[group]Run npm test
2026-01-05T10:00:01.1000000Z npm test
2026-01-05T10:00:01.2000000Z ##[endgroup]
2026-01-05T10:00:04.0000000Z ✔ reads an empty file (2 ms)
2026-01-05T10:00:04.1000000Z ✖ rounds to the cent (5 ms)
2026-01-05T10:00:04.2000000Z   AssertionError: 10.01 == 10.02
2026-01-05T10:00:04.3000000Z       at test/round.test.js:14:3
2026-01-05T10:00:04.4000000Z ##[error]Process completed with exit code 1.
2026-01-05T10:00:05.0000000Z Cleaning up`;

export function prDesk({ env = {} } = {}) {
  const root = tmpDir('peix-desk-');
  const file = join(root, 'prs.json');
  const posted = join(root, 'posted');
  const now = Date.now();
  const iso = min => new Date(now - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');
  const day = 24 * 60;

  const rollup = state => ({ nodes: state ? [{ commit: { statusCheckRollup: { state } } }] : [] });
  const asked = login => ({ nodes: [{ requestedReviewer: { login } }] });
  const team = slug => ({ nodes: [{ requestedReviewer: { slug } }] });

  const pushed = (by, min) => ({
    nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: iso(min), actor: FACES[by] }],
  });

  const askedAt = (by, login, min) => ({
    nodes: [
      {
        createdAt: iso(min),
        actor: { login: by, __typename: 'User' },
        requestedReviewer: { __typename: 'User', login },
      },
    ],
  });

  /** A PR's entry: open, green, on main, unless `more` says otherwise. */
  const pr = (author, title, made, moved, more = {}) => {
    const { checks = 'SUCCESS', head = `${title.length}abc${made}`, look = {}, ...rest } = more;

    return {
      state: 'OPEN',
      title,
      author: FACES[author],
      createdAt: iso(made),
      updatedAt: iso(moved),
      headRefOid: oid(head.replace(/[^0-9a-f]/g, '')),
      headRefName: title
        .toLowerCase()
        .replace(/[^a-z]+/g, '-')
        .slice(0, 24),
      baseRefName: 'main',
      baseRefOid: oid('ba5e'),
      headRepository: { nameWithOwner: 'acme/widgets' },
      commits: rollup(checks),
      ...rest,
      look: { changedFiles: 1, additions: 6, deletions: 2, ...look },
    };
  };

  const prs = {
    'acme/widgets#61': pr('me', 'Retry a failed export before giving up', 2 * day, 50, {
      headRefName: 'retry-export',
      reviewDecision: 'CHANGES_REQUESTED',
      pushes: pushed('me', 300),
      diff: RETRY + RETRY_TEST,
      look: {
        body: 'An export that fails once is tried again, each time after a longer wait.\n\nNothing changes for one that works the first time.',
        changedFiles: 2,
        additions: 13,
        deletions: 4,
        words: [{ id: 901, by: 'mara', at: iso(52), state: 'CHANGES_REQUESTED', body: '' }],
        threads: [
          {
            id: 7001,
            path: 'src/retry.js',
            line: 11,
            hunk: `@@ -8,9 +8,14 @@ export const LIMIT = 5;\n \n /** Runs \`job\`, again when it fails, up to LIMIT times. */\n export async function retry(job) {\n-  for (let turn = 0; turn < LIMIT; turn++) {\n+  for (let turn = 0; turn <= LIMIT; turn++) {`,
            words: [
              { by: 'mara', at: iso(52), body: 'This runs one time too many: `<=` tries six times when `LIMIT` is 5.' },
            ],
          },
          {
            id: 7002,
            path: 'src/retry.js',
            line: 18,
            hunk: `@@ -8,9 +8,14 @@ export const LIMIT = 5;\n+    } catch (error) {\n+      const wait = 200 * 2 ** turn;\n+\n+      log(error);`,
            words: [
              { by: 'mara', at: iso(50), body: 'Do we want the whole error in the log? It holds the file’s contents.' },
            ],
          },
        ],
        checks: [
          { id: 501, name: 'unit tests', conclusion: 'SUCCESS', run: 301 },
          { id: 502, name: 'lint', conclusion: 'SUCCESS', run: 301 },
        ],
      },
    }),
    'acme/alpha#40': pr('me', 'Round amounts the same way everywhere', day, 95, {
      checks: 'FAILURE',
      reviewRequests: asked('kenji'),
      pushes: pushed('me', 100),
      diff: PAGES.replaceAll('pages.js', 'round.js'),
      look: {
        body: 'One function rounds, and everything calls it.',
        checks: [
          { id: 511, name: 'unit tests', conclusion: 'FAILURE', run: 311, log: LOG },
          { id: 512, name: 'lint', conclusion: 'SUCCESS', run: 311 },
        ],
      },
    }),
    'acme/widgets#72': pr('joel', 'Show a page at a time in the export list', 200, 65, {
      reviewRequests: asked('me'),
      asks: askedAt('joel', 'me', 65),
      reviewDecision: 'REVIEW_REQUIRED',
      mergeStateStatus: 'BLOCKED',
      diff: PAGES + RETRY_TEST,
      look: {
        body: 'The list grew past a thousand rows, and the browser stopped answering.\n\n- twenty rows a page\n- the page is in the address, so a link opens the same one',
        changedFiles: 2,
        additions: 7,
        deletions: 0,
        checks: [{ id: 521, name: 'unit tests', conclusion: 'SUCCESS', run: 321 }],
      },
    }),
    'acme/bravo#18': pr('priya', 'Let the cache expire by itself', 3 * day, 130, {
      head: 'e18b',
      viewerLatestReview: { submittedAt: iso(2 * day), state: 'DISMISSED', commit: { oid: oid('01d18') } },
      reviews: { nodes: [{ author: FACES.me, state: 'DISMISSED', submittedAt: iso(2 * day) }] },
      pushes: pushed('priya', 130),
      reviewRequests: asked('me'),
      asks: askedAt('priya', 'me', 130),
      diff: PAGES.replaceAll('pages.js', 'cache.js'),
      look: {
        body: 'An entry goes after an hour, without a job to clean up.',
        changedFiles: 1,
        additions: 1,
        deletions: 0,
        words: [{ id: 911, by: 'me', at: iso(2 * day), state: 'DISMISSED', body: '', oid: oid('01d18') }],
        compare: {
          [oid('01d18')]: {
            status: 'ahead',
            files: [{ filename: 'src/cache.js', status: 'modified', additions: 1, deletions: 1, patch: PAGES_SINCE }],
          },
        },
        checks: [{ id: 531, name: 'unit tests', conclusion: 'SUCCESS', run: 331 }],
      },
    }),
    'acme/alpha#44': pr('me', 'Name the export after its month', day, 20, {
      reviewDecision: 'APPROVED',
      mergeStateStatus: 'CLEAN',
      diff: PAGES.replaceAll('pages.js', 'name.js'),
      look: {
        body: '`export-2026-01.csv`, not `export (3).csv`.',
        words: [{ id: 921, by: 'priya', at: iso(20), state: 'APPROVED', body: '' }],
        checks: [{ id: 541, name: 'unit tests', conclusion: 'SUCCESS', run: 341 }],
      },
    }),
    'acme/widgets#65': pr('me', 'Keep the filter when you go back', day, 400, {
      reviewRequests: asked('kenji'),
      reviewDecision: 'REVIEW_REQUIRED',
      mergeStateStatus: 'BLOCKED',
      pushes: pushed('me', 420),
      diff: PAGES,
    }),
    'acme/bravo#21': pr('tomas', 'Read the settings once', 300, 240, {
      checks: 'FAILURE',
      reviewRequests: asked('me'),
      asks: askedAt('tomas', 'me', 240),
      diff: PAGES,
      look: { checks: [{ id: 551, name: 'unit tests', conclusion: 'FAILURE', run: 351, log: LOG }] },
    }),
    'acme/widgets#58': pr('joel', 'Drop the old export format', 5 * day, day, {
      head: 'f58',
      reviewDecision: 'CHANGES_REQUESTED',
      viewerLatestReview: { submittedAt: iso(day), state: 'CHANGES_REQUESTED', commit: { oid: oid('f585') } },
      look: {
        words: [
          {
            id: 931,
            by: 'me',
            at: iso(day),
            state: 'CHANGES_REQUESTED',
            body: 'Two clients still read it.',
            oid: oid('f585'),
          },
        ],
      },
      diff: PAGES,
    }),
    'acme/alpha#47': pr('me', 'Try exports in the background', day, 600, {
      isDraft: true,
      mergeStateStatus: 'DRAFT',
      diff: PAGES,
    }),
    'acme/alpha#12': pr('kenji', 'Sort by date, then by name', 40 * day, 30 * day, {
      reviewRequests: asked('me'),
      asks: askedAt('kenji', 'me', 30 * day),
      diff: PAGES,
    }),
    'acme/bravo#3': pr('me', 'Try a smaller font', 50 * day, 42 * day, {
      reviewDecision: 'APPROVED',
      mergeStateStatus: 'CLEAN',
      look: { words: [{ id: 941, by: 'joel', at: iso(42 * day), state: 'APPROVED', body: '' }] },
      diff: PAGES,
    }),
    'acme/widgets#80': pr('kenji', 'Move the settings to their own page', 500, 45, {
      reviewRequests: team('core'),
      diff: PAGES,
    }),
    'acme/widgets#81': pr('tomas', 'Say why an import failed', 900, 700, { reviewRequests: team('core'), diff: PAGES }),
    'acme/bravo#25': pr('mara', 'Use the shared date picker', 2 * day, day, {
      reviewRequests: team('core'),
      diff: PAGES,
    }),
  };

  // a review of yours is on a commit: the one it is on still
  prs['acme/widgets#58'].headRefOid = oid('f585');

  mkdirSync(root, { recursive: true });
  const save = () => writeFileSync(file, JSON.stringify(prs));
  const read = () => JSON.parse(readFileSync(file, 'utf8'));

  save();

  return {
    root,
    file,
    iso,
    oid,
    env: {
      FAKEGH_PRS: file,
      FAKEGH_POSTED: posted,
      FAKEGH_DESK_LOG: join(root, 'asked'),
      FAKEGH_FAIL: join(root, 'fail'),
      FAKEGH_POST_FAIL: join(root, 'post-fail'),
      ORG: 'acme',
      PR_TTL_MS: '0',
      PR_MERGE_ASK_MS: '50',
      ...env,
    },
    read,

    /** GitHub moves: `change` is given every PR by its name. */
    write(change) {
      const next = read();

      change(next);
      writeFileSync(file, JSON.stringify(next));
    },

    posted: () => {
      try {
        return readFileSync(posted, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map(line => JSON.parse(line));
      } catch {
        return []; // nothing yet
      }
    },

    asked: () => {
      try {
        return readFileSync(join(root, 'asked'), 'utf8').trim().split('\n').filter(Boolean);
      } catch {
        return []; // nothing yet
      }
    },

    head: key => read()[key].headRefOid,
  };
}

export const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    stdio: 'pipe',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
  })
    .toString()
    .trim();

/** A checkout of acme/widgets whose GitHub is a bare repo beside it, with `retry-export` on main. */
export function deskRepo() {
  const root = realpathSync(tmpDir('peix-desk-repo-'));
  const bare = join(root, 'bare.git');
  const cwd = join(root, 'widgets');

  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  execFileSync('git', ['init', '-q', '-b', 'main', cwd]);
  git(cwd, 'remote', 'add', 'origin', 'https://github.com/acme/widgets.git');
  git(cwd, 'config', `url.${bare}.insteadOf`, 'https://github.com/acme/widgets.git');
  git(cwd, 'config', 'user.name', 't');
  git(cwd, 'config', 'user.email', 't@t');
  git(cwd, 'config', 'commit.gpgsign', 'false');

  const commit = (files, words) => {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text);
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-qm', words);
    return git(cwd, 'rev-parse', 'HEAD');
  };

  commit({ 'base.txt': 'one\n', 'both.txt': 'one\n' }, 'base');
  git(cwd, 'push', '-q', 'origin', 'main');
  git(cwd, 'remote', 'set-head', 'origin', 'main');
  return { root, bare, cwd, commit, tip: ref => git(bare, 'rev-parse', ref) };
}

/** The same with a claude that answers by a plan (fakeloop), for a scenario: `meta`, and `plan(rounds)`. `setup`: what the
 *  board's setup file says as it starts, in a file beside the desk's. */
export function deskBoard({ env = {}, prefs = {}, setup = null } = {}) {
  const desk = prDesk({ env });
  const file = join(desk.root, 'plan.json');
  const config = join(desk.root, 'config.json');
  const plan = rounds => writeFileSync(file, JSON.stringify(rounds));

  plan([]);
  if (setup) writeFileSync(config, JSON.stringify(setup));

  return {
    ...desk,
    plan,
    meta: {
      server: true,
      prefs,
      env: {
        ...(setup && { CONFIG_FILE: config }),
        ...desk.env,
        LOOP_BIN: join(import.meta.dirname, 'fakes', 'fakeloop.mjs'),
        FAKELOOP_PLAN: file,
        FAKELOOP_LOG: join(desk.root, 'loop.log'),
        LOOPS_TICK_MS: '150',
        LOOP_PR_MS: '200',
      },
    },
  };
}
