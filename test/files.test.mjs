// A file beside the chat (server/files.mjs): which files a chat may see, what is covered till you ask, what is shown to
// nobody, and what is said of a file that is no text, too large, on a branch alone, or growing.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { coveredWhy, fileOf, newSession } from '../server.mjs';
import { takenBack } from '../server/before.mjs';
import { CLAUDE_DIR, SCRATCH_DIR, STATE_FILE } from '../server/env.mjs';
import { carryOffered, offer } from '../server/files.mjs';
import { filesFor } from '../server/open-box.mjs';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const root = realpathSync(tmpDir('peix-files-'));
const repo = join(root, 'storefront');
const tree = join(root, 'trees', 'totals');
const PRIVATE = '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----\nabc\n';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

/** @param {string} path @param {string | Buffer} [text] */
const put = (path, text = `${path}\n`) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
};

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

before(() => {
  put(join(repo, 'src/a.js'), 'const a = 1;\n');
  put(join(repo, 'shot.png'), PNG);
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'one');
  git('checkout', '-qb', 'fix/old-report');
  put(join(repo, 'old/report.js'), 'old();\n');
  put(join(repo, 'old/.env'), 'TOKEN=x\n');
  git('add', '.');
  git('commit', '-qm', 'two');
  git('checkout', '-q', 'main');
  git('worktree', 'add', '-q', '-b', 'totals', tree);
  put(join(repo, '.env'), 'TOKEN=x\n');
  put(join(repo, '.env.example'), 'TOKEN=\n');
  put(join(repo, 'src/keys.txt'), PRIVATE);
  put(join(root, 'outside.txt'), 'elsewhere\n');
  put(join(root, 'reports/week.md'), '# Week\n');
  symlinkSync(join(root, 'outside.txt'), join(repo, 'way-out.txt'));
  symlinkSync(join(repo, '.env'), join(repo, 'plain.txt'));
});

/** A chat in the repo's src, its transcript the words given. */
const chat = (words = '') => {
  const file = put(join(root, 'transcripts', `${Math.random()}.jsonl`), `${JSON.stringify({ text: words })}\n`);

  return Object.assign(newSession(`c${Math.random()}`, file), { cwd: join(repo, 'src') });
};

const ask = (session, path, more = {}) => fileOf({ session, path, ...more });

const refused = (promise, status, why) =>
  assert.rejects(promise, (/** @type {any} */ error) => error.status === status && why.test(error.message));

test('what a box offered a chat, wherever it is, and nothing beside it', async () => {
  const session = chat();
  const other = chat();
  const away = join(root, 'away');
  const outside = put(join(away, 'outside.txt'), 'elsewhere\n');
  const inner = put(join(away, 'inner/deep.txt'), 'deep\n');

  await refused(ask(session, outside), 403, /outside the chat’s folder/);
  assert.equal((await filesFor(session, `${outside}:3`))[0].path, outside);
  assert.equal((await ask(session, outside)).text, 'elsewhere\n');
  await refused(ask(session, inner), 403, /outside the chat’s folder/);
  await refused(ask(other, outside), 403, /outside the chat’s folder/);

  // a folder: its rows once its list is open, a level at a time
  await filesFor(other, `${away}/`);
  await refused(ask(other, outside), 403, /outside the chat’s folder/);
  assert.equal((await ask(other, away)).kind, 'folder');
  assert.equal((await ask(other, outside)).kind, 'text');
  await refused(ask(other, inner), 403, /outside the chat’s folder/);
  assert.equal((await ask(other, dirname(inner))).kind, 'folder');
  assert.equal((await ask(other, inner)).text, 'deep\n');

  // a link in the repo opens nothing outside it, found by its name or not
  symlinkSync(put(join(root, 'far.txt')), join(repo, 'far-link.txt'));
  const third = chat();

  assert.equal((await filesFor(third, '../far-link.txt'))[0].path, join(repo, 'far-link.txt'));
  await assert.rejects(ask(third, join(repo, 'far-link.txt')), { status: 403, unnamed: false }); // and no box is named as the way
  rmSync(join(repo, 'far-link.txt'));

  // the chat its process moves to, by a /clear, has what its tabs show
  const next = chat();

  carryOffered(session.id, next.id);
  assert.equal((await ask(next, outside)).text, 'elsewhere\n');
});

test('the chat’s folder, its repo and its worktrees, and `same` till it changes', async () => {
  const session = chat();
  const file = await ask(session, join(repo, 'src/a.js'));

  assert.deepEqual([file.kind, file.text, file.size], ['text', 'const a = 1;\n', 13]);
  assert.deepEqual(await ask(session, join(repo, 'src/a.js'), { seen: file.tag }), { same: true });
  put(join(repo, 'src/a.js'), 'const a = 2;\nlet b;\n');
  assert.equal((await ask(session, join(repo, 'src/a.js'), { seen: file.tag })).text, 'const a = 2;\nlet b;\n');
  assert.equal((await ask(session, join(tree, 'src/a.js'))).kind, 'text', 'a worktree of it, outside the repo');
  const list = await ask(session, repo);

  assert.equal(list.kind, 'folder');

  assert.deepEqual(list.entries.slice(0, 2), [
    { name: 'src', folder: true },
    { name: '.env', folder: false, size: 8 },
  ]);

  assert.ok(!list.entries.some(entry => entry.name === '.git'));
  await refused(ask(session, join(repo, 'gone.js')), 404, /not there any more/);
  await refused(ask(session, 'src/a.js'), 400, /Which file/);
});

test('outside it, only what the chat’s words or its tools name', async () => {
  const path = join(root, 'outside.txt');
  const session = chat(`I wrote ${path} and the folder ${root}/reports, over "~/x".`);

  await refused(ask(session, path), 403, /outside the chat/);
  await refused(ask(chat(), path, { said: path }), 403, /outside the chat/); // the chat never said it
  assert.equal((await ask(session, path, { said: path })).text, 'elsewhere\n');
  assert.equal((await ask(session, path)).text, 'elsewhere\n', 'known from then on');
  assert.equal((await ask(session, join(root, 'reports'), { said: `${root}/reports` })).kind, 'folder');
  assert.equal((await ask(session, join(root, 'reports/week.md'))).kind, 'text', 'and what is in a folder it named');
  await refused(ask(session, join(root, 'trees'), { said: `${root}/reports` }), 403, /outside/);

  const tool = chat();

  tool.touched.set(path, null);
  assert.equal((await ask(tool, path)).kind, 'text', 'one of its tools was given it');
});

test('a name typed or said in another case, or with its accent in the other form, is the file it finds', async ctx => {
  if (process.platform === 'linux') return ctx.skip('a Linux’s disk tells them apart');

  const notes = put(join(root, 'away', 'Notes.txt'), 'the notes\n');
  const report = put(join(root, 'away', 'Relato\u0301rio.txt'), 'o relatório\n');

  /** @type {[string, string, string][]} */
  const ways = [
    [join(root, 'AWAY', 'notes.txt'), notes, 'the notes\n'],
    [join(root, 'away', 'relat\u00f3rio.txt'), report, 'o relatório\n'],
  ];

  for (const [typed, real, text] of ways) {
    // found by the box, which offers it
    const boxed = chat();

    await refused(ask(boxed, typed), 403, /outside the chat’s folder/);
    assert.equal((await filesFor(boxed, typed)).length, 1, 'the box finds it');
    assert.equal((await ask(boxed, typed)).text, text);
    assert.equal((await ask(boxed, real)).text, text);

    // named by the chat's words
    assert.equal((await ask(chat(`see ${typed} for it`), typed, { said: typed })).text, text);
  }

  // a chat whose folder is held in another case: its files are still its own
  const elsewhere = Object.assign(chat(), { cwd: join(root, 'Storefront', 'src') });

  assert.equal((await ask(elsewhere, join(repo, 'src/a.js'))).kind, 'text');
});

test('a link is followed first: out of the folder it is refused, to a covered file it is covered', async () => {
  const session = chat('see way-out.txt');

  await refused(ask(session, join(repo, 'way-out.txt')), 403, /outside the chat/);
  await refused(ask(session, join(repo, 'way-out.txt'), { said: 'way-out.txt' }), 403, /outside the chat/);
  assert.equal((await ask(session, join(repo, 'plain.txt'))).kind, 'covered');
});

test('Claude Code’s keys and the board’s own folder: never, whoever names them', async () => {
  const key = put(join(CLAUDE_DIR, 'sessions', '12.ab.key'));
  const snap = put(join(CLAUDE_DIR, 'shell-snapshots', 'a.sh'));
  const state = put(join(dirname(STATE_FILE), 'key'));
  const link = join(repo, 'k.txt');
  const session = chat([key, snap, state].join(' '));

  symlinkSync(key, link);

  for (const path of [key, snap, link, join(CLAUDE_DIR, 'shell-snapshots')]) {
    session.touched.set(path, null);
    offer(session.id, [path]);
    assert.deepEqual(await filesFor(session, path), [], 'no box offers it');
    await refused(ask(session, path, { said: path, show: true }), 403, /Claude Code’s own/);
  }

  session.touched.set(state, null);
  offer(session.id, [state]);
  await refused(ask(session, state, { said: state, show: true }), 403, /board’s own/);
  const scratch = put(join(SCRATCH_DIR, 'notes.md'), 'mine\n');

  assert.equal((await ask(Object.assign(chat(), { cwd: SCRATCH_DIR }), scratch)).text, 'mine\n', 'a chat of no folder');
});

test('an environment file and a key say what they are, and come when asked for', async () => {
  const session = chat();
  const env = await ask(session, join(repo, '.env'));

  assert.deepEqual([env.kind, env.why, 'text' in env], ['covered', 'An environment file', false]);
  assert.equal((await ask(session, join(repo, '.env'), { show: true })).text, 'TOKEN=x\n');
  assert.equal((await ask(session, join(repo, '.env.example'))).kind, 'text');
  assert.equal((await ask(session, join(repo, 'src/keys.txt'))).why, 'It has a private key in it');

  for (const name of [
    '.env.local',
    'prod.env',
    'id_ed25519',
    'server.pem',
    '.npmrc',
    'credentials.json',
    'secrets.yaml',
    'acme.tfvars',
    'application_default_credentials.json',
    'secrets.production.yaml',
    'values-secret.yaml',
    'kubeconfig.yaml',
    'terraform.tfstate',
    'terraform.tfstate.backup',
    '.dev.vars',
    '.yarnrc.yml',
    '.config/gh/hosts.yml',
  ]) {
    assert.ok(coveredWhy(`/x/${name}`), name);
  }

  for (const name of [
    '.env.example',
    'id_rsa.pub',
    'environment.js',
    'secrets-page.tsx',
    'key.js',
    'keys/index.js',
    'secretary.json',
    'secrets.example.yaml',
    'kubeconfig.go',
    '.dev.vars.example',
    'hosts.yml',
    '.claude/settings.json',
  ]) {
    assert.equal(coveredWhy(`/x/${name}`), null, name);
  }
});

test('a text with a token in it is covered whatever its name; one that only names them is not', async () => {
  const session = chat();
  const token = (head, length) => head + 'a1B2'.repeat(10).slice(0, length);
  const file = put(join(repo, 'src/auth.json'), `{ "github": "${token('ghp_', 36)}" }\n`);
  const covered = await ask(session, file);

  assert.deepEqual([covered.kind, covered.why, 'text' in covered], ['covered', 'It has a token in it', false]);
  assert.equal((await ask(session, file, { show: true })).kind, 'text');

  for (const text of [
    token('gho_', 36),
    token('github_pat_', 40),
    `key = AKIA${'A1B2'.repeat(4)}`,
    token('xoxb-', 30),
    `{"refresh_token": "${token('', 40)}"}`,
  ]) {
    assert.equal(coveredWhy('/x/notes.md', text), 'It has a token in it', text);
  }

  for (const text of [
    'ghp_…',
    'it starts with xoxb- or AKIA',
    '{ "refresh_token": "string" }',
    'refresh_token: true',
  ]) {
    assert.equal(coveredWhy('/x/notes.md', text), null, text);
  }
});

test('a file on a branch alone, covered by the same rules', async () => {
  const session = chat();
  const old = await ask(session, join(repo, 'old/report.js'), { ref: 'fix/old-report' });

  assert.deepEqual([old.kind, old.text, old.ref], ['text', 'old();\n', 'fix/old-report']);

  assert.deepEqual(await ask(session, join(repo, 'old/report.js'), { ref: 'fix/old-report', seen: old.tag }), {
    same: true,
  });

  assert.equal((await ask(session, join(repo, 'old/.env'), { ref: 'fix/old-report' })).kind, 'covered');
  await refused(ask(session, join(repo, 'old/none.js'), { ref: 'fix/old-report' }), 404, /not on fix\/old-report/);
  await refused(ask(session, join(repo, 'old/report.js'), { ref: '--output=x' }), 400, /Which branch/);
  await refused(ask(session, join(root, 'outside.txt'), { ref: 'main' }), 403, /outside the chat’s repo/);
});

test('no text, too large, a pipe; the end of a log, then what was added to it', async () => {
  const session = chat();

  put(join(repo, 'src/blob.bin'), Buffer.from([1, 0, 2]));
  assert.equal((await ask(session, join(repo, 'src/blob.bin'))).kind, 'binary');
  const big = put(join(repo, 'src/big.log'), 'a line of the log\n'.repeat(200_000));

  assert.deepEqual(Object.keys(await ask(session, big)).sort(), ['at', 'kind', 'path', 'size', 'tag']);
  const end = await ask(session, big, { end: true });

  assert.equal(end.kind, 'text');
  assert.ok(end.text.length <= 1e6 && end.text.startsWith('a line'), 'from the start of a line');
  assert.equal(end.skipped + end.text.length, end.size);
  appendFileSync(big, 'one more\n');
  const more = await ask(session, big, { end: true, seen: end.tag, after: end });

  assert.deepEqual([more.kind, more.text], ['more', 'one more\n']);
  put(big, 'started again\n');

  assert.equal((await ask(session, big, { end: true, after: { ...end, ...more } })).text, 'started again\n');

  // read while a letter is half written: the letter waits, and what is there reads as it is
  for (const letter of ['ç', '✓', '🐟']) {
    const bytes = Buffer.from(`instalação ${letter}`);
    const log = put(join(repo, 'src/cut.log'), bytes.subarray(0, -1));
    const cut = await ask(session, log, { end: true });

    assert.equal(cut.text, 'instalação ');
    appendFileSync(log, bytes.subarray(-1));
    const rest = await ask(session, log, { end: true, seen: cut.tag, after: cut });

    assert.deepEqual([rest.kind, rest.text, rest.end], ['more', letter, bytes.length]);
  }

  // run again into the same file, as long as before or longer: the new run alone, never its end under the old one
  const run = (word, count) => `${`${word} a check\n`.repeat(count)}${word} at the end\n`;
  const log = put(join(repo, 'src/test.log'), run('FAIL', 400));
  const first = await ask(session, log, { end: true });

  for (const count of [400, 420]) {
    writeFileSync(log, run('pass', count));
    const again = await ask(session, log, { end: true, seen: first.tag, after: first });

    assert.deepEqual([again.ino, again.kind, again.text], [first.ino, 'text', run('pass', count)]);
  }

  const older = put(join(repo, 'src/older.log'), Buffer.from('instala\xe7\xe3o\n', 'latin1'));

  assert.equal((await ask(session, older, { end: true })).text, 'instalação\n', 'an older encoding still reads');

  // a line shortened by its bytes, in the middle of a letter: that letter alone is lost
  const good = '✓ açúcar — ok\n';
  const short = Buffer.concat([Buffer.from(good), Buffer.from('✓ aç').subarray(0, -1), Buffer.from(`\n${good}`)]);
  const cutLog = put(join(repo, 'src/cut.log'), short);

  assert.equal((await ask(session, cutLog, { end: true })).text, `${good}✓ a\ufffd\n${good}`);

  execFileSync('mkfifo', [join(repo, 'src/pipe')]);
  await refused(ask(session, join(repo, 'src/pipe')), 403, /no file/);
});

test('a file opened after Claude edited it comes with its text before your last word’s edits', async () => {
  const path = put(join(repo, 'src/orders.js'), 'one\nTWO\nthree\n\tfour\nfive\nSIX\n');
  const at = second => `2026-12-26T10:00:${String(second).padStart(2, '0')}.000Z`;

  /** @param {number} second @param {object} result */
  const edit = (second, result) =>
    `${JSON.stringify({ type: 'user', timestamp: at(second), toolUseResult: { filePath: path, originalFile: null, ...result } })}\n`;

  const hunk = (newStart, ...lines) => ({ structuredPatch: [{ oldStart: newStart, newStart, lines }] });

  const session = Object.assign(chat(), { lastUserAt: at(10) });

  session.touched.set(path, at(12));

  writeFileSync(
    session.file,
    edit(5, hunk(1, '-zero', '+one')) + // before your word
      edit(12, hunk(1, ' one', '-two', '+TWO', ' three')) +
      // a tab at a line's head is two spaces in what Claude Code writes of an edit
      edit(14, hunk(3, ' three', '   four', '+five', '-six', '+SIX')),
  );

  assert.equal((await ask(session, path, { base: true })).before, 'one\ntwo\nthree\n\tfour\nsix\n');
  assert.equal((await ask(session, path)).before, undefined, 'only when it is asked for');
  assert.equal((await ask(session, join(repo, 'src/a.js'), { base: true })).before, undefined, 'not one of its edits');

  // changed some other way since: no telling what it was
  put(path, 'elsewhere\n');
  assert.equal((await ask(session, path, { base: true })).before, undefined);
  appendFileSync(session.file, edit(16, { originalFile: 'the whole of it\n', structuredPatch: [] }));
  session.lastUserAt = at(15);
  assert.equal((await ask(session, path, { base: true })).before, 'the whole of it\n');
  session.lastUserAt = at(20);
  assert.equal((await ask(session, path, { base: true })).before, undefined, 'nothing since your word');
  assert.equal(takenBack('a\nb\n', [{ newStart: 1, lines: [' a', '+c'] }]), null);
});

test('over the wire: the file, its refusal in words, and a picture that runs nothing', async () => {
  const { dir, chats } = makeFixture(join(root, 'claude'), [
    { cwd: repo, title: 'A', prompt: 'hi', reply: 'ok', at: new Date() },
  ]);

  const srv = await startTestServer({ claudeDir: dir });
  const at = `api/sessions/${chats[0].id}`;

  try {
    const file = await srv.api(`${at}/file?path=${encodeURIComponent(join(repo, 'src/a.js'))}`);

    assert.equal(file.body.kind, 'text');
    const not = await srv.api(`${at}/file?path=${encodeURIComponent(join(root, 'outside.txt'))}`);

    assert.deepEqual([not.status, Object.keys(not.body)], [403, ['error', 'unnamed']]);

    const picture = await fetch(
      `${srv.url}${at}/picture?path=${encodeURIComponent(join(repo, 'shot.png'))}&key=${srv.key}`,
    );

    assert.equal(picture.headers.get('content-type'), 'image/png');
    assert.match(picture.headers.get('content-security-policy'), /default-src 'none'.*sandbox/);
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()), PNG);
    assert.equal((await srv.api(`${at}/picture?path=${encodeURIComponent(join(repo, 'src/a.js'))}`)).status, 415);
  } finally {
    await srv.stop();
  }
});

after(() => rmSync(root, { recursive: true, force: true }));
