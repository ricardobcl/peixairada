// What the boxes that open anything find on this Mac (2026-12-24, server/open-box.mjs): a typed path from the chat's
// folder, its repo's top, your home or the root, with its line, or on a branch alone; a file of the repo by any of its
// name, never an ignored one nor one deleted; the newest in Downloads, none half there, a folder that may not be read taken quietly; and never Claude Code's
// own keys or the board's folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../scripts/fixture.mjs';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';

const dir = tmpDir('peix-box-');
const repo = join(dir, 'shop');
const downloads = join(dir, 'down');
const claude = join(dir, 'claude');
const files = ['src/cart/total.ts', 'src/cart/total.test.ts', 'src/total-tax.ts', 'docs/GUIDE.md', 'README.md'];

for (const file of [...files, 'dist/total.js']) {
  mkdirSync(join(repo, file, '..'), { recursive: true });
  writeFileSync(join(repo, file), file);
}

writeFileSync(join(repo, '.gitignore'), 'dist/\n');
execFileSync('git', ['init', '-q', repo]);

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

writeFileSync(join(repo, 'src/till.ts'), 'till');
git('add', 'src/till.ts');
git('commit', '-qm', 'one');
git('checkout', '-qb', 'old-till');
git('commit', '-qm', 'two', '--allow-empty');
git('mv', 'src/till.ts', 'src/till-old.ts');
git('commit', '-qm', 'three');
git('checkout', '-q', '-');
git('add', 'README.md', 'src/cart'); // the rest is new, and as much the repo's

mkdirSync(downloads, { recursive: true });

const { chats } = makeFixture(claude, [
  { cwd: join(repo, 'src'), title: 'The cart', prompt: 'add it up', reply: 'Added.' },
]);

const served = async (use, env = {}) => {
  const srv = await startTestServer({ claudeDir: claude, env: { DOWNLOADS_DIR: downloads, ...env } });

  try {
    await use(srv);
  } finally {
    await srv.stop();
  }
};

test('a file by its path, or by its name', async () => {
  await served(async srv => {
    const find = async text =>
      (await srv.api(`api/sessions/${chats[0].id}/named-files?q=${encodeURIComponent(text)}`)).body.files;

    const names = async text => (await find(text)).map(file => file.rel);

    assert.deepEqual((await find('cart/total.ts:42'))[0], {
      path: join(repo, 'src/cart/total.ts'),
      rel: 'src/cart/total.ts',
      line: 42,
      exact: true,
    }); // from the chat's folder

    assert.equal((await find('docs/GUIDE.md'))[0].exact, true, 'from the top of its repo');
    assert.equal((await find(join(repo, 'README.md')))[0].exact, true, 'from the root');
    assert.equal((await find('../docs'))[0].folder, true, 'a folder');
    assert.equal((await find('cart'))[0].folder, true, 'a folder of the chat’s own, by its name');
    assert.equal((await find('total.test.ts'))[0].exact, true, 'one file has that name');

    assert.deepEqual((await find('src/till-old.ts:3'))[0], {
      path: join(repo, 'src/till-old.ts'),
      rel: 'src/till-old.ts',
      line: 3,
      ref: 'old-till',
      exact: true,
    });

    assert.deepEqual(await names('till'), ['src/till.ts']);
    rmSync(join(repo, 'src/till.ts'));
    assert.deepEqual(await names('till'), [], 'one deleted, and git not told');
    assert.deepEqual(await names('total'), ['src/cart/total.ts', 'src/total-tax.ts', 'src/cart/total.test.ts']);
    assert.deepEqual(await names('cart total'), ['src/cart/total.ts', 'src/cart/total.test.ts']);
    assert.deepEqual(await names('guide'), ['docs/GUIDE.md']);
    assert.deepEqual(await names('nothing of the kind'), []);
    assert.deepEqual(await names('--help'), [], 'a text is no option of git’s');
    assert.equal((await srv.api('api/sessions/none/named-files?q=a')).status, 404);

    writeFileSync(join(claude, 'history.jsonl'), '{}');
    assert.deepEqual(await names(join(claude, 'history.jsonl')), [], 'Claude Code’s own');
    assert.deepEqual(await names(srv.env.STATE_FILE), [], 'the board’s own');
  });
});

test('the newest in Downloads, and a no taken quietly', async () => {
  await served(async srv => {
    assert.deepEqual((await srv.api('api/downloads')).body, { files: [] });

    ['old.pdf', 'new.png', 'half.crdownload', '.hidden'].forEach((name, index) => {
      writeFileSync(join(downloads, name), name);
      utimesSync(join(downloads, name), 4e9 + index, 4e9 + index); // a time of their own: made in the same moment
    });

    mkdirSync(join(downloads, 'a folder'), { recursive: true });
    const { files: newest } = (await srv.api('api/downloads')).body;

    assert.deepEqual(
      newest.map(file => file.name),
      ['new.png', 'old.pdf'],
    );

    // what it answered with opens beside a chat, what it left out does not
    const status = async name =>
      (await srv.api(`api/sessions/${chats[0].id}/file?path=${encodeURIComponent(join(downloads, name))}`)).status;

    assert.deepEqual([await status('new.png'), await status('.hidden')], [200, 403]);

    chmodSync(downloads, 0o000);

    try {
      const no = await srv.api('api/downloads');

      assert.equal(no.status, 200);
      assert.deepEqual(no.body, { files: [], refused: true });
    } finally {
      chmodSync(downloads, 0o700);
    }
  });
});
