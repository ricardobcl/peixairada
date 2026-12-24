// What a path in a chat's words is (server/paths.mjs): one file, several, a folder, a file on a branch alone, or nothing.
// A real repo in a temp dir, a worktree of it, a repo beside it, and a chat whose tools read some of its files.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fold, newSession, pathsOf } from '../server.mjs';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const root = realpathSync(tmpDir('peix-paths-'));
const repo = join(root, 'storefront');
const tree = join(repo, '.claude', 'worktrees', 'totals');
const beside = join(root, 'widgets');

const put = (dir, files) => {
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), `${file}\n`);
  }
};

const git = (dir, ...args) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

before(() => {
  put(repo, [
    'package.json',
    'src/orders/totals.js',
    'src/orders/index.js',
    'src/cart/index.js',
    'src/app/[id]/page.tsx',
    'src/app/(shop)/page.tsx',
    'docs/My notes.md',
    '.gitignore',
  ]);

  writeFileSync(join(repo, '.gitignore'), '.claude/\ndist/\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'one');
  git(repo, 'checkout', '-qb', 'old-report');
  put(repo, ['old/report.js']);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'two');
  git(repo, 'checkout', '-q', 'main');
  git(repo, 'worktree', 'add', '-q', '-b', 'totals', tree);
  put(repo, ['src/fresh.js', 'dist/out.js']); // untracked, and ignored
  put(beside, ['lib/button.js']);
  git(beside, 'init', '-q');
});

const chat = (cwd = repo) => Object.assign(newSession('a', null), { cwd });

const reads = (session, ...files) => {
  for (const file of files) {
    fold(session, {
      type: 'assistant',
      timestamp: new Date().toISOString(),
      message: { id: 'm', content: [{ type: 'tool_use', id: file, name: 'Read', input: { file_path: file } }] },
    });
  }

  return session;
};

const ask = async (session, ...words) => (await pathsOf(session, words)).answers;
const file = path => ({ kind: 'file', path });

test('a path from the folder, the repo’s top, a home, an address, and one that is nothing', async () => {
  const said = await ask(
    chat(join(repo, 'src', 'orders')),
    '../../package.json',
    './totals.js',
    'src/orders/totals.js',
    join(repo, 'package.json'),
    `file://${repo}/docs/My%20notes.md`,
    'src/app/[id]/page.tsx',
    'src/app/(shop)/page.tsx',
    'dist/out.js',
    'src/orders/gone.js',
    '/api/sessions',
    'and/or',
    '\0',
  );

  assert.deepEqual(said, [
    file(join(repo, 'package.json')),
    file(join(repo, 'src/orders/totals.js')),
    file(join(repo, 'src/orders/totals.js')),
    file(join(repo, 'package.json')),
    file(join(repo, 'docs/My notes.md')),
    file(join(repo, 'src/app/[id]/page.tsx')),
    file(join(repo, 'src/app/(shop)/page.tsx')),
    file(join(repo, 'dist/out.js')),
    null,
    null,
    null,
    null,
  ]);
});

test('~ is your home', async () => {
  const had = process.env.HOME;

  process.env.HOME = root;

  try {
    assert.deepEqual(await ask(chat(), '~/storefront/package.json'), [file(join(repo, 'package.json'))]);
  } finally {
    process.env.HOME = had;
  }
});

test('a file by its end: one, one git does not know yet, and several, those the chat touched first', async () => {
  const session = reads(chat(), join(repo, 'src/cart/index.js'));
  const said = await ask(session, 'orders/totals.js', 'totals.js', 'fresh.js', 'index.js', 'ndex.js');

  assert.deepEqual(said.slice(0, 3), [
    file(join(repo, 'src/orders/totals.js')),
    file(join(repo, 'src/orders/totals.js')),
    file(join(repo, 'src/fresh.js')),
  ]);

  assert.deepEqual(said[3], {
    kind: 'several',
    count: 2,
    files: [
      { path: join(repo, 'src/cart/index.js'), touched: true },
      { path: join(repo, 'src/orders/index.js'), touched: false },
    ],
  });

  assert.equal(said[4], null, 'an ending is of whole names');
});

test('a folder: by its place or its end, a bare word never', async () => {
  assert.deepEqual(await ask(chat(), 'src/orders', 'orders/', 'orders', 'app/[id]/'), [
    { kind: 'folder', path: join(repo, 'src/orders') },
    { kind: 'folder', path: join(repo, 'src/orders') },
    null,
    { kind: 'folder', path: join(repo, 'src/app/[id]') },
  ]);
});

test('a file on a branch alone says which, from the top or from the folder', async () => {
  const branch = { kind: 'branch', ref: 'old-report', path: join(repo, 'old/report.js') };

  assert.deepEqual(await ask(chat(), 'old/report.js', 'report.js'), [branch, null]);

  assert.deepEqual(
    await ask(chat(), join(repo, '.claude/worktrees/gone-since/old/report.js')),
    [branch],
    'and by the place it had in a worktree that has gone',
  );
});

test('the chat’s own worktree: its file there, not the same one in the main checkout', async () => {
  const edited = reads(chat(), join(tree, 'src/orders/totals.js'));

  assert.deepEqual(await ask(edited, 'src/orders/totals.js', 'totals.js'), [
    file(join(tree, 'src/orders/totals.js')),
    file(join(tree, 'src/orders/totals.js')),
  ]);

  assert.deepEqual(await ask(chat(tree), 'src/cart/index.js'), [file(join(tree, 'src/cart/index.js'))]);
});

test('a repo beside it: by its name, by a path only one has, and by the end of a file the chat read there', async () => {
  assert.deepEqual(await ask(chat(), 'widgets/lib/button.js', 'lib/button.js', 'button.js'), [
    file(join(beside, 'lib/button.js')),
    file(join(beside, 'lib/button.js')),
    null,
  ]);

  assert.deepEqual(await ask(reads(chat(), join(beside, 'lib/button.js')), 'button.js'), [
    file(join(beside, 'lib/button.js')),
  ]);
});

test('a repo the chat only read a file of is asked nothing by git, whose config there could run a command (2026-12-24)', async () => {
  const strange = join(root, 'unpacked');
  const ran = join(root, 'ran');
  const trust = join(process.env.CLAUDE_DIR, '.claude.json');

  put(strange, ['README.md', 'lib/odd-one.js']);
  git(strange, 'init', '-q');
  git(strange, 'add', '.');
  appendFileSync(join(strange, '.git', 'config'), `[core]\n\tfsmonitor = "touch '${ran}'; false"\n`);

  const asked = () => ask(reads(chat(), join(strange, 'README.md')), 'README.md', 'odd-one.js');

  const said = await asked();

  assert.ok(!existsSync(ran), 'nothing of that repo’s ran');
  assert.deepEqual(said, [file(join(strange, 'README.md')), null], 'the file it read, no other');

  mkdirSync(dirname(trust), { recursive: true });
  writeFileSync(trust, JSON.stringify({ projects: { [strange]: { hasTrustDialogAccepted: true } } }));

  try {
    assert.deepEqual((await asked())[1], file(join(strange, 'lib/odd-one.js')), 'one you trusted is listed');
    assert.ok(!existsSync(ran), 'its config still running nothing');
  } finally {
    rmSync(trust);
  }
});

test('a git that does not answer holds nothing up: what the disk knows is said, the rest is late', async () => {
  const slow = join(root, 'slow-git');
  const other = join(root, 'other');

  put(other, ['src/a.js']);
  git(other, 'init', '-q');
  writeFileSync(slow, '#!/bin/sh\nsleep 20\n');
  chmodSync(slow, 0o755);

  const { dir, chats } = makeFixture(join(root, 'claude'), [
    { cwd: other, title: 'Slow', prompt: 'where?', reply: 'src/a.js', at: new Date() },
  ]);

  const srv = await startTestServer({ claudeDir: dir, env: { GIT_BIN: slow, PATHS_WAIT_MS: '1500' } });

  try {
    const from = Date.now();
    const { body } = await srv.post(`api/sessions/${chats[0].id}/paths`, { words: ['src/a.js', 'a.js'] });

    assert.ok(Date.now() - from < 6000);
    assert.deepEqual(body, { answers: [file(join(other, 'src/a.js')), null], late: [1] });
    assert.equal((await srv.post(`api/sessions/${chats[0].id}/paths`, {})).status, 400);
    assert.equal((await srv.post('api/sessions/nobody/paths', { words: [] })).status, 404);
  } finally {
    await srv.stop();
  }
});

after(() => rmSync(root, { recursive: true, force: true }));
