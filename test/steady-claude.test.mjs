// A drawer's claude runs from one path whatever its version (2026-12-13, steadyClaude): macOS knows a bare binary by
// its path, and Claude Code puts each version at its own, so each update was asked again for every folder. A clone in
// the install's folders with `current` for the version; Claude Code reads how it was installed off them. Its file is
// `Claude Code`, the name macOS asks by.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

const { steadyClaude } = await import('../server.mjs');

const MACHO = Buffer.from('cffaedfe', 'hex'); // MH_MAGIC_64, as an arm64 or x86_64 binary starts

function binary(file, body) {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, Buffer.concat([MACHO, Buffer.from(body)]), { mode: 0o755 });

  return file;
}

test("a versioned claude is cloned as `Claude Code` in its install's folders, again for the next version", async () => {
  const dir = realpathSync(tmpDir('peix-steady-'));
  const root = join(dir, 'state', 'bin', 'claude');
  const link = join(dir, 'bin', 'claude');

  mkdirSync(join(dir, 'bin'));
  symlinkSync(binary(join(dir, 'Caskroom', 'claude-code', '2.1.311', 'claude'), 'one'), link);
  const out = await steadyClaude(link, root);

  assert.equal(
    out,
    join(root, dir, 'Caskroom', 'claude-code', 'current', 'Claude Code'),
    'still a Homebrew cask, by path',
  );

  assert.equal(readFileSync(out, 'utf8').slice(4), 'one');
  assert.equal(statSync(out).mode & 0o777, 0o755);
  const first = statSync(out).ino;

  assert.equal(await steadyClaude(link, root), out);
  assert.equal(statSync(out).ino, first, 'the same binary is not cloned again');

  // brew upgrade: the link moves to the next version's folder, and the clone is replaced where it stands
  unlinkSync(link);
  symlinkSync(binary(join(dir, 'Caskroom', 'claude-code', '2.1.332', 'claude'), 'two, longer'), link);
  assert.equal(await steadyClaude(link, root), out, 'the path macOS knows it by');
  assert.equal(readFileSync(out, 'utf8').slice(4), 'two, longer');
  assert.notEqual(statSync(out).ino, first, 'renamed over: a claude running the old one keeps its file');

  // the native installer's file is its version alone, which says nothing in a question of macOS's
  const native = binary(join(dir, '.local', 'share', 'claude', 'versions', '2.1.332'), 'native');

  assert.equal(
    await steadyClaude(native, root),
    join(root, dir, '.local', 'share', 'claude', 'versions', 'Claude Code'),
  );
});

test('what has no version in its path, is no binary or is not there runs as it is', async () => {
  const dir = realpathSync(tmpDir('peix-steady-'));
  const root = join(dir, 'state', 'bin', 'claude');
  const plain = binary(join(dir, 'bin', 'claude'), 'one');
  const script = join(dir, 'mise', 'installs', 'claude', '2.1.311', 'bin', 'claude');

  mkdirSync(join(script, '..'), { recursive: true });
  writeFileSync(script, '#!/usr/bin/env node\n', { mode: 0o755 });

  assert.equal(await steadyClaude(plain, root), plain);
  assert.equal(await steadyClaude(script, root), script, 'a script answers as its interpreter, beside its files');

  assert.equal(
    await steadyClaude(join(dir, 'nowhere', '1.0.0', 'claude'), root),
    join(dir, 'nowhere', '1.0.0', 'claude'),
  );
});

test("npm's claude, a binary named claude.exe in a Node version's folders, is cloned too", async () => {
  const dir = realpathSync(tmpDir('peix-steady-'));
  const root = join(dir, 'state', 'bin', 'claude');
  const npm = join(dir, 'node', 'v26.1.0', 'lib', 'node_modules', '@anthropic-ai', 'claude-code', 'bin');

  assert.equal(
    await steadyClaude(binary(join(npm, 'claude.exe'), 'npm'), root),
    join(root, npm.replace('v26.1.0', 'current'), 'Claude Code'),
  );
});

test("a version manager's shim runs as it is: it picks its tool by the name it was run as", async () => {
  const dir = realpathSync(tmpDir('peix-steady-'));
  const root = join(dir, 'state', 'bin', 'claude');

  for (const [manager, shim] of [
    ['volta', join('Cellar', 'volta', '2.0.2', 'bin', 'volta-shim')],
    ['mise', join('Cellar', 'mise', '2026.12.3', 'bin', 'mise')],
  ]) {
    const link = join(dir, manager, 'claude');

    mkdirSync(join(link, '..'), { recursive: true });
    symlinkSync(binary(join(dir, shim), manager), link);
    assert.equal(await steadyClaude(link, root), link, `${manager} knows no tool called Claude Code`);
  }
});
