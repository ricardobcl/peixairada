// Plugins installed from Settings (2026-12-19, server/plugin-sources.mjs): a source as typed read; a GitHub repo — here a
// folder of bare repos (PLUGIN_GITHUB) — looked at without loading anything, installed only once the Mac's dialog (the
// fake osascript's) says yes and then live, with no restart; turned off and on; an update looked for, taken and taken
// back; a repo that names its keys giving only a signed tip; a folder used where it is and watched; the list a PUT
// cannot write, followed when the file is edited by hand; and an entry removed with its clone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { alive, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { parseSource } from '../server/plugin-sources.mjs';

test('plugins: a source as typed', () => {
  assert.deepEqual(parseSource('acme/tools'), { kind: 'github', repo: 'acme/tools', path: null, ref: null });

  assert.deepEqual(parseSource('https://github.com/acme/tools/tree/main/hello'), {
    kind: 'github',
    repo: 'acme/tools',
    path: 'hello',
    ref: 'main',
  });

  assert.deepEqual(parseSource('git@github.com:acme/tools.git'), {
    kind: 'github',
    repo: 'acme/tools',
    path: null,
    ref: null,
  });

  assert.deepEqual(parseSource('acme/tools/a/b@v1.2'), {
    kind: 'github',
    repo: 'acme/tools',
    path: 'a/b',
    ref: 'v1.2',
  });

  assert.equal(parseSource('~/x').kind, 'folder');
  assert.ok(parseSource('acme').error);
  assert.ok(parseSource('acme/../etc').error);
  assert.ok(parseSource('acme/tools@--upload-pack=x').error);
});

const SERVER = word =>
  `export const start = ctx => ctx.route(() => ({ body: { word: ${JSON.stringify(word)}, pid: process.pid } }));\n`;

/** A throwaway repo of plugins: its bare origin under `github/<owner>/<repo>.git`, and a clone that commits and pushes. */
function repoOf(github, name, files) {
  const dev = tmpDir('peix-plugdev-');
  const key = join(dev, '.key');
  const origin = join(github, `${name}.git`);

  const git = (signed, ...args) =>
    execFileSync(
      'git',
      [
        ...(signed
          ? ['-c', 'gpg.format=ssh', '-c', `user.signingkey=${key}`, '-c', 'commit.gpgsign=true']
          : ['-c', 'commit.gpgsign=false']),
        '-c',
        'core.hooksPath=/dev/null',
        '-C',
        dev,
        ...args,
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 't',
          GIT_AUTHOR_EMAIL: 't@example.com',
          GIT_COMMITTER_NAME: 't',
          GIT_COMMITTER_EMAIL: 't@example.com',
        },
      },
    ).trim();

  const put = more => {
    for (const [file, body] of Object.entries(more)) {
      mkdirSync(dirname(join(dev, file)), { recursive: true });
      writeFileSync(join(dev, file), body);
    }
  };

  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 't', '-f', key]);
  writeFileSync(join(dev, '.gitignore'), '.key*\n');
  git(false, 'init', '-q', '-b', 'main');
  put(files);
  git(false, 'add', '-A');
  git(false, 'commit', '-q', '-m', 'first');
  mkdirSync(dirname(origin), { recursive: true });
  execFileSync('git', ['clone', '-q', '--bare', dev, origin]);
  git(false, 'remote', 'add', 'origin', origin);

  return {
    signers: () =>
      `t@example.com namespaces="git" ${readFileSync(`${key}.pub`, 'utf8').trim().split(' ').slice(0, 2).join(' ')}\n`,
    push: (more, subject, { signed = false } = {}) => {
      put(more);
      git(false, 'add', '-A');
      git(signed, 'commit', '-q', '-m', subject);
      git(false, 'push', '-q', 'origin', 'main');
      return git(false, 'rev-parse', 'HEAD');
    },
  };
}

test('plugins: installed from GitHub or a folder, live, on the Mac’s word alone', { timeout: 120_000 }, async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'hello/plugin.json': JSON.stringify({ name: 'hello', api: 7, version: '1.0.0', server: 'server.mjs' }),
    'hello/server.mjs': SERVER('olá'),
    'bye/plugin.json': JSON.stringify({ name: 'bye', api: 7, server: 'server.mjs' }),
    'bye/server.mjs': SERVER('adeus'),
  });

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ x: { hello: { greeting: 'olá' } } }));
  const srv = await startTestServer({ dir, env: { PLUGIN_GITHUB: github, PLUGIN_WATCH_MS: '100' } });
  const dialogs = () => readFileSync(join(dir, 'opened.dialogs'), 'utf8').trim().split('\n');
  const answer = button => writeFileSync(join(dir, 'opened.answer'), button);
  const state = async () => (await srv.api('api/plugins')).body;
  const word = async name => (await srv.api(`api/x/${name}/`)).body;
  const listed = () => JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')).plugins;

  try {
    // a look: what it holds and at which commit, nothing loaded, nothing written
    const { look } = (await srv.post('api/plugins/look', { source: 'acme/tools' })).body;

    assert.deepEqual(
      [
        look.kind,
        look.source,
        look.plugins.map(plugin => plugin.name),
        look.commit.subject,
        look.signed,
        look.installable,
      ],
      ['github', 'acme/tools@main', ['bye', 'hello'], 'first', null, true],
    );

    assert.equal((await srv.api('api/x/hello/')).status, 404, 'nothing runs from a look');
    assert.equal(listed(), undefined);

    // the Mac says no: nothing installed
    answer('Cancel');
    const no = await srv.post('api/plugins/install', { look: look.id });

    assert.equal(no.status, 409);
    assert.match(no.body.error, /the Mac’s dialog said no/);

    assert.match(
      dialogs()[0],
      /Install the plugins bye, hello on the board\? \/ {2}\/ From GitHub, acme\/tools@main \/ Commit [0-9a-f]{7} — first \(\d{4}-\d\d-\d\d\), not signed \/ {2}\/ It runs as you/,
    );

    assert.equal(listed(), undefined, 'the list as it was');

    // …yes: cloned to its own folder, listed, running at once
    answer('OK');
    const yes = await srv.post('api/plugins/install', { look: look.id });

    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    const [entry] = listed();

    assert.deepEqual(
      [entry.github, entry.ref, entry.dir === entry.clone, /^[0-9a-f]{40}$/.test(entry.commit)],
      ['acme/tools', 'main', true, true],
    );

    assert.ok(existsSync(join(dir, 'plugin-repos', 'acme-tools', 'hello', 'plugin.json')));
    assert.deepEqual(await word('hello'), { word: 'olá', pid: (await word('hello')).pid });
    assert.equal((await srv.post('api/plugins/install', { look: look.id })).status, 410, 'a look is installed once');

    // off: its process gone; on: back
    const id = 'gh:acme/tools';
    const { pid } = await word('hello');

    await srv.post('api/plugins/set', { id, on: false });
    assert.equal((await srv.api('api/x/hello/')).status, 404);
    await waitFor(() => !alive(pid), { what: 'its process gone' });
    assert.equal(listed()[0].off, true);
    await srv.post('api/plugins/set', { id, on: true });
    assert.equal((await word('hello')).word, 'olá');

    // an update: looked for, said, taken through the dialog, and back
    tools.push({ 'hello/server.mjs': SERVER('olá outra vez') }, 'say it again');
    const news = (await srv.post('api/plugins/check', {})).body.entries[0].news;

    assert.deepEqual([news.count, news.commits.map(commit => commit.subject), news.why], [1, ['say it again'], null]);
    assert.equal((await word('hello')).word, 'olá', 'looked for, not taken');
    const updated = await srv.post('api/plugins/update', { id });

    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.match(dialogs().at(-1), /Update acme\/tools — 1 new commit\? .*say it again/);
    assert.equal((await word('hello')).word, 'olá outra vez');
    assert.equal(listed()[0].prev, entry.commit);
    assert.deepEqual((await state()).entries[0].news, { count: 0, at: news.at }, 'up to date, as of that look');
    await srv.post('api/plugins/back', { id });
    assert.equal((await word('hello')).word, 'olá');
    assert.equal(listed()[0].commit, entry.commit);

    // a repo that names its keys: only a signed tip
    tools.push({ '.github/allowed_signers': tools.signers() }, 'name the keys', { signed: true });
    await srv.post('api/plugins/check', {});
    await srv.post('api/plugins/update', { id });
    tools.push({ 'hello/server.mjs': SERVER('unsigned') }, 'unsigned');
    const refused = (await srv.post('api/plugins/check', {})).body.entries[0].news;

    assert.match(refused.why, /names the keys it signs with, and the new tip is not signed/);
    assert.equal((await srv.post('api/plugins/update', { id })).status, 409);

    tools.push({ 'hello/server.mjs': SERVER('signed') }, 'signed', { signed: true });
    await srv.post('api/plugins/check', {});
    assert.equal((await srv.post('api/plugins/update', { id })).status, 200);
    assert.equal((await word('hello')).word, 'signed');

    // a folder: used where it is, watched while you build it
    const folder = realpathSync(tmpDir('peix-plugdir-'));

    writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'mine', api: 7, server: 'server.mjs' }));
    writeFileSync(join(folder, 'server.mjs'), SERVER('first'));
    const own = (await srv.post('api/plugins/look', { source: folder })).body.look;

    assert.deepEqual([own.kind, own.commit, own.plugins[0].name], ['folder', null, 'mine']);
    assert.equal((await srv.post('api/plugins/install', { look: own.id })).status, 200);
    assert.equal((await word('mine')).word, 'first');
    await srv.post('api/plugins/set', { id: folder, watch: true });
    // saved again every 3 s until it is heard (2026-12-21): macOS starts a watch on its own time, and a save in its first
    // few ms is told to nobody
    let savedAt = 0;

    await waitFor(
      async () => {
        if (Date.now() - savedAt > 3000) {
          writeFileSync(join(folder, 'server.mjs'), SERVER('saved'));
          savedAt = Date.now();
        }

        return (await srv.api('api/x/mine/')).body?.word === 'saved';
      },
      { what: 'a save started it again' },
    );

    assert.equal(existsSync(join(folder, 'plugin.json')), true);

    // the list: never a PUT's; a hand edit followed live
    const put = await srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ plugins: ['/tmp'] }),
    });

    assert.equal(put.status, 400);
    const file = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'));

    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({ ...file, plugins: file.plugins.filter(other => other !== folder && other.dir !== folder) }),
    );

    await waitFor(async () => (await srv.api('api/x/mine/')).status === 404, { what: 'a hand edit followed' });

    // removed: its clone gone with it
    await srv.post('api/plugins/remove', { id });
    assert.equal(existsSync(join(dir, 'plugin-repos', 'acme-tools')), false);
    assert.deepEqual(listed(), []);
    assert.deepEqual((await state()).entries, []);
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});
