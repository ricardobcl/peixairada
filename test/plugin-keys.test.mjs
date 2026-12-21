// The keys a plugin repo's updates are held to (2026-12-21, server/plugin-updates.mjs): pinned at the commit whose list
// you last said yes to. A tip that adds, takes away or drops them asks the Mac, naming them; an entry from before the pin
// is held to its installed commit's; going back keeps them; and git failing to read them is a refusal, never "it names
// none".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { repoOf, SERVER } from './plugin-repo.mjs';

const KEYS = '.github/allowed_signers';
const ID = 'gh:acme/tools';

test('plugins: the keys an update must be signed by are the ones you said yes to', { timeout: 120_000 }, async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');
  const config = join(dir, 'config.json');

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'plugin.json': JSON.stringify({ name: 'hello', api: 8, server: 'server.mjs' }),
    'server.mjs': SERVER('one'),
  });

  const first = tools.push({ [KEYS]: tools.signers() }, 'name the keys', { signed: true });
  const srv = await startTestServer({ dir, env: { PLUGIN_GITHUB: github } });
  const answer = button => writeFileSync(join(dir, 'opened.answer'), button);
  const said = () => readFileSync(join(dir, 'opened.dialogs'), 'utf8').trim().split('\n').at(-1);
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id: ID, ...body });
  const check = async () => (await post('check')).body.entries[0].news;
  const listed = () => JSON.parse(readFileSync(config, 'utf8')).plugins[0];
  const word = async () => (await srv.api('api/x/hello/')).body.word;

  /** The file edited by hand, and followed. */
  const edit = async change => {
    const file = JSON.parse(readFileSync(config, 'utf8'));

    file.plugins[0] = change(file.plugins[0]);
    writeFileSync(config, JSON.stringify(file));
    await new Promise(done => setTimeout(done, 600)); // three of the server's looks at it (CONFIG_POLL_MS)
  };

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    assert.deepEqual([look.signed.ok, look.signed.by], [true, 't@example.com']);
    await post('install', { look: look.id });
    assert.equal(listed().keys, first, 'pinned as it is installed');

    // an entry from before the pin: held to its installed commit's list
    await edit(({ keys, ...entry }) => entry);
    tools.push({ 'server.mjs': SERVER('unsigned') }, 'unsigned');
    assert.match((await check()).why, /names the keys it signs with, and the new tip is not signed/);

    // a key added: asked, the key named; a No leaves all as it was
    const two = tools.push({ 'server.mjs': SERVER('two'), [KEYS]: tools.signers('t', 'ana') }, 'and Ana', {
      signed: true,
    });

    const added = await check();

    assert.deepEqual([added.why, added.asks], [null, 'the keys its updates are signed with change']);
    assert.match(added.keys.added[0], /^ana@example\.com \(SHA256:[\w+/]{10}…\)$/);
    answer('Cancel');
    assert.equal((await post('update')).status, 409);
    assert.deepEqual([await word(), listed().commit], ['one', first]);
    answer('OK');
    assert.equal((await post('update')).status, 200);
    assert.match(said(), /signed by t@example\.com .*It changes the keys .* \/ \+ ana@example\.com \(SHA256/);
    assert.deepEqual([await word(), listed().commit, listed().keys], ['two', two, two]);

    // …and trusted from then on
    tools.push({ 'server.mjs': SERVER('hers') }, 'hers', { signed: 'ana' });
    const hers = await check();

    assert.deepEqual([hers.why, hers.asks, hers.signed], [null, null, { ok: true, by: 'ana@example.com' }]);
    await post('update');
    assert.equal(await word(), 'hers');

    // back before she was: her key stays trusted, and an unsigned commit is as refused as ever
    await post('back');

    assert.deepEqual(
      [await word(), listed().commit, listed().keys !== two, listed().prev],
      ['two', two, true, undefined],
    );

    assert.equal((await check()).signed.by, 'ana@example.com');

    // the pin that cannot be read is an error, never a repo that asks for nothing
    const { keys } = listed();

    await edit(entry => ({ ...entry, keys: 'a'.repeat(40) }));
    const lost = await check();

    assert.ok(lost.error, JSON.stringify(lost));
    assert.equal((await post('update')).status, 409);
    await edit(entry => ({ ...entry, keys }));

    // the list dropped by a commit as signed as any: asked, in plain words, and only then does anybody's commit pass
    const none = tools.push({ [KEYS]: null, 'server.mjs': SERVER('free') }, 'no more keys', { signed: true });
    const dropped = await check();

    assert.deepEqual([dropped.why, dropped.keys.none, dropped.keys.gone.length], [null, true, 2]);
    answer('Cancel');
    await post('update');
    assert.equal(await word(), 'two');
    answer('OK');
    await post('update');
    assert.match(said(), /It takes away the list of keys .* whoever can push to the repo can bring you code\./);
    assert.deepEqual([await word(), listed().commit, listed().keys], ['free', none, undefined]);
    tools.push({ 'server.mjs': SERVER('anyone') }, 'anyone');
    assert.deepEqual([(await check()).why, (await check()).asks], [null, 'its repo names no keys to sign with']);
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});

test('plugins: back past the commit that named the keys, and no further than its own', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'plugin.json': JSON.stringify({ name: 'hello', api: 8, server: 'server.mjs' }),
    'server.mjs': SERVER('one'),
  });

  const srv = await startTestServer({ dir, env: { PLUGIN_GITHUB: github } });
  const said = () => readFileSync(join(dir, 'opened.dialogs'), 'utf8').trim().split('\n').at(-1);
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id: ID, ...body });
  const check = async () => (await post('check')).body.entries[0].news;
  const word = async () => (await srv.api('api/x/hello/')).body.word;

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    await post('install', { look: look.id });
    tools.push({ [KEYS]: tools.signers(), 'server.mjs': SERVER('named') }, 'name the keys', { signed: true });
    await check();
    assert.equal((await post('update')).status, 200);
    assert.match(said(), /It names the keys its updates must be signed with from here on: \/ \+ t@example\.com/);
    assert.equal(await word(), 'named');

    const back = await post('back');

    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.match(said(), /back to the commit it was at before\? .*first .*not signed/);
    assert.equal(await word(), 'one');
    assert.equal((await post('back')).status, 409, 'once: there is no commit before it known');

    // at a commit that names no key, and held to those it named all the same
    tools.push({ 'server.mjs': SERVER('unsigned') }, 'unsigned');
    assert.match((await check()).why, /the new tip is not signed/);
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});

test('plugins: an update asked for twice at once is taken once', async () => {
  const github = realpathSync(tmpDir('peix-github-'));
  const dir = tmpDir('peix-');

  const tools = repoOf(join(github, 'acme'), 'tools', {
    'plugin.json': JSON.stringify({ name: 'hello', api: 8, server: 'server.mjs' }),
    'server.mjs': SERVER('one'),
  });

  const srv = await startTestServer({ dir, env: { PLUGIN_GITHUB: github } });
  const post = (path, body = {}) => srv.post(`api/plugins/${path}`, { id: ID, ...body });

  try {
    const { look } = (await post('look', { source: 'acme/tools' })).body;

    await post('install', { look: look.id });
    tools.push({ 'server.mjs': SERVER('two') }, 'two');
    await post('check');
    const both = await Promise.all([post('update'), post('update')]);

    assert.deepEqual(both.map(one => one.status).sort(), [200, 409]);
    await waitFor(async () => (await srv.api('api/x/hello/')).body?.word === 'two', { what: 'the update' });
  } finally {
    await srv.stop();
    rmSync(github, { recursive: true, force: true });
  }
});
