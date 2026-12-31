// Plugins (2026-11-27): folders the setup file names, loaded at boot (server/plugins.mjs). Checked here: what loads and
// what is refused and why (an API newer than the board's, a start that throws, a folder others can write to), that the board
// serves on without them; a plugin's routes under /api/x/<name>/, keyed; its settings from the file's `x.<name>`; its
// words read off the transcript and carried on the chat's summary; its page parts in the page and their hashes in the
// page's policy; its events on the stream; that a PUT cannot name a plugin; and
// (2026-12-02) its process: its environment, the ways it ends — an import or a start that never does, a late throw, a
// rejection, a held thread — each that plugin's alone, and none left when the board goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { chatLines, makeFixture, replyLines, toolLines } from '../scripts/fixture.mjs';
import { PLUGIN_API, PLUGIN_API_MIN } from '../lib/plugin-range.mjs';
import { alive, sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const HELLO_SERVER = `
export function start(ctx) {
  ctx.onText((bag, text) => {
    for (const [id] of text.matchAll(/HELLO-\\d+/g)) (bag.ids ||= []).includes(id) || bag.ids.push(id);
  });

  ctx.summarize(bag => (bag.ids?.length ? { ids: bag.ids } : null));

  ctx.route(async ({ method, path, query, body }) => {
    if (method === 'GET' && path === '/ping') return { body: { pong: true, config: ctx.config(), query } };
    if (method === 'GET' && path === '/env') return { body: { pid: process.pid, names: Object.keys(process.env) } };
    if (method === 'GET' && path === '/chat') return { body: { title: (await ctx.chat(query.id))?.title ?? null } };

    if (method === 'POST' && path === '/shout') {
      ctx.broadcast('shout', body);
      return { status: 201, body: { ok: true } };
    }

    if (path === '/oops') throw new Error('a route that throws');
    if (path === '/loop') return { body: 1n };
  });
}
`;

const HELLO_PAGE = `window.peix.ext.register('hello', { rows: () => [{ t: 'Say hello', fn() {} }] });\n`;

/** A plugin's folder: its manifest and its files. */
function plugin(dir, manifest, files = {}) {
  mkdirSync(dir, { recursive: true, mode: 0o755 });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
}

test('plugins: loaded or refused, their routes, words, page parts and events', { timeout: 60_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));

  plugin(
    join(plugs, 'hello'),
    { name: 'hello', api: 8, version: '0.1.0', server: 'server.mjs', page: 'page.js', css: 'page.css' },
    { 'server.mjs': HELLO_SERVER, 'page.js': HELLO_PAGE, 'page.css': '.hello-mark { color: red; }\n' },
  );

  plugin(
    join(plugs, 'broken'),
    { name: 'broken', api: 8, server: 'server.mjs' },
    {
      'server.mjs': "export function start(ctx) { ctx.route(() => null); throw new Error('no start for me'); }\n",
    },
  );

  plugin(join(plugs, 'older'), { name: 'older', api: 99 });
  plugin(join(plugs, 'loose'), { name: 'loose', api: 3 });
  chmodSync(join(plugs, 'loose'), 0o775); // others may write to it: refused

  const claudeDir = tmpDir('peix-plugfix-');
  const cwd = realpathSync(tmpDir('peix-plugcwd-'));

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [{ cwd, prompt: 'what broke in HELLO-42?', reply: 'HELLO-42 and HELLO-7' }]);

  const dir = tmpDir('peix-');
  const config = { plugins: [plugs], x: { hello: { greeting: 'olá' } } };

  writeFileSync(join(dir, 'config.json'), JSON.stringify(config));
  const srv = await startTestServer({ dir, claudeDir });

  try {
    const { body: state } = await srv.api('api/plugins');
    const loaded = state.entries.flatMap(entry => entry.plugins);
    const by = Object.fromEntries(loaded.map(entry => [entry.name || entry.dir, entry]));

    assert.equal(state.api, PLUGIN_API);
    assert.equal(by.hello.ok, true, 'hello loads');
    assert.equal(by.hello.version, '0.1.0');
    assert.deepEqual([by.hello.server, by.hello.page, by.hello.css], [true, true, true]);
    assert.equal(by.broken.ok, false, 'a start that throws: not loaded');
    assert.match(by.broken.error, /no start for me/);
    assert.equal(by.older.ok, false, 'a newer API: not loaded');

    assert.match(
      by.older.error,
      new RegExp(`needs a newer board: it asks for the plugin API 99, this one has ${PLUGIN_API}`),
    );

    assert.match(
      loaded.find(entry => entry.dir.endsWith('/loose')).error,
      /can be written by others/,
      'a folder others can write to: not even read',
    );

    // its routes: its own path, keyed, its config the file's x.hello; a failed plugin has none, a throw is a 500
    const ping = await srv.api(`api/x/hello/ping?who=me&key=${srv.key}`);

    assert.deepEqual(
      ping.body,
      { pong: true, config: { greeting: 'olá' }, query: { who: 'me' } },
      "the query, the board's key left out of it",
    );

    assert.equal((await fetch(`${srv.url}api/x/hello/ping`)).status, 401, 'no key, no answer');

    assert.equal(
      (await srv.api('api/x/broken/ping')).status,
      404,
      'a plugin that did not start answers nothing — the route it gave before it threw went with it',
    );

    assert.equal((await srv.api('api/x/hello/nothing')).status, 404);
    assert.equal((await srv.api('api/x/hello/oops')).status, 500);
    assert.match((await srv.api('api/x/hello/oops')).body.error, /a route that throws/);
    assert.equal((await srv.api('api/alive')).ok, true, 'the board serves on');

    // a process of its own, with none of the board's configuration in its environment; a chat asked of the board
    const { pid, names } = (await srv.api('api/x/hello/env')).body;

    assert.equal(pid, by.hello.pid, 'the process Settings names');

    assert.deepEqual(
      names.filter(name => /^(PORT|STATE_FILE|CONFIG_FILE|KEY_MODE|PEIX_TEST_PARENT|PLUGIN_\w+)$/.test(name)),
      [],
    );

    assert.equal(
      (await srv.api('api/x/hello/loop')).status,
      500,
      'an answer that is no plain JSON is an error, not the end of it',
    );

    assert.match((await srv.api(`api/x/hello/chat?id=${chat.id}`)).body.title, /HELLO-42/);
    assert.equal((await srv.api('api/x/hello/chat?id=none')).body.title, null);

    // its words, off the transcript, on the chat's summary; those said since; and the chat read again, begun again
    const said = async () => (await srv.api('api/sessions')).body.sessions.find(entry => entry.id === chat.id).x;
    const ids = async () => (await said())?.hello?.ids.join();

    await waitFor(said, { what: 'the words on the summary' });
    assert.deepEqual(await said(), { hello: { ids: ['HELLO-42', 'HELLO-7'] } });

    const more = chatLines({ id: chat.id, cwd, prompt: 'and HELLO-9?', reply: 'HELLO-9 too', at: new Date() });
    const before = readFileSync(chat.file, 'utf8');

    appendFileSync(chat.file, `${more.map(line => JSON.stringify(line)).join('\n')}\n`);
    await waitFor(async () => (await ids()) === 'HELLO-42,HELLO-7,HELLO-9', { what: 'a word said since' });
    writeFileSync(chat.file, before.replaceAll('HELLO-7', 'nothing')); // shorter than was read: read again, whole
    await waitFor(async () => (await ids()) === 'HELLO-42', { what: 'the bag begun again' });

    // the page: its CSS and its script after the board's, the script's hash in the page's policy
    const page = await fetch(srv.url, { headers: { 'x-peix-key': srv.key } });
    const html = await page.text();
    const block = `\n// the hello plugin's page\n${HELLO_PAGE}\n//# sourceURL=hello/page.js\n`;

    assert.ok(html.includes(`<script>${block}</script>`), 'its script is put in');
    assert.ok(html.indexOf(`<script>${block}`) > html.indexOf('})();\n</script>'), "…after the page's own");
    assert.ok(html.includes('<style data-plugin="hello">\n.hello-mark'), 'its CSS too');
    const hash = createHash('sha256').update(block).digest('base64');

    assert.ok(page.headers.get('content-security-policy').includes(`'sha256-${hash}'`), 'its script may run');

    // its events, on the stream every page hears
    const response = await fetch(`${srv.url}events?key=${srv.key}`);
    const reader = response.body.getReader();
    const dec = new TextDecoder();
    let heard = '';

    await waitFor(async () => {
      const { value } = await reader.read();

      heard += dec.decode(value, { stream: true });
      return heard.includes('event: snapshot');
    });

    assert.match(heard, new RegExp(`"plugins":\\{"api":${PLUGIN_API}`), 'the snapshot says the plugins');
    await srv.post('api/x/hello/shout', { word: 'olá' });

    await waitFor(
      async () => {
        const { value } = await reader.read();

        heard += dec.decode(value, { stream: true });
        return heard.includes('event: x\n');
      },
      { what: "the plugin's event" },
    );

    assert.match(heard, /event: x\ndata: \{"plugin":"hello","event":"shout","data":\{"word":"olá"\}\}/);
    reader.cancel().catch(() => {});

    // a PUT never names a plugin (test/plugin-sources.test.mjs has Settings' own way)
    const put = await srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ plugins: ['/tmp'] }),
    });

    assert.equal(put.status, 400);
    assert.match(put.body.error, /not by a PUT/);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')).plugins, [plugs], 'the file as it was');
  } finally {
    await srv.stop();
  }
});

test('plugins: what fails in its own process leaves the board up', { timeout: 60_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));

  const named = (name, server) =>
    plugin(join(plugs, name), { name, api: 8, server: 'server.mjs' }, { 'server.mjs': server });

  named('late', "export const start = () => setTimeout(() => { throw new Error('late throw'); }, 1500);\n");
  named('reject', "export const start = () => setTimeout(() => Promise.reject(new Error('unheard')), 1500);\n");
  named('spins', 'for (;;);\n');
  named('waits', 'await new Promise(() => {});\n');
  named('slow', 'export const start = () => new Promise(() => {});\n');
  named('leaves', 'process.exit(0);\n');

  named(
    'stuck',
    `export const start = ctx => ctx.route(({ path }) => {
      if (path === '/spin') for (;;);
      return { body: { up: true } };
    });\n`,
  );

  const dir = tmpDir('peix-');

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));

  const srv = await startTestServer({
    dir,
    env: { PLUGIN_START_MS: '4000', PLUGIN_BEAT_MS: '1000' }, // room for `npm test`, every file at once
  });

  const pids = [];

  const look = async () => {
    const loaded = (await srv.api('api/plugins')).body.entries.flatMap(entry => entry.plugins);

    for (const entry of loaded) if (entry.pid) pids.push(entry.pid);
    return Object.fromEntries(loaded.map(entry => [entry.name, entry]));
  };

  try {
    const first = await look();

    for (const name of ['spins', 'waits', 'slow']) {
      assert.equal(first[name].ok, false, `${name}: not loaded`);
      assert.match(first[name].error, /start took over 4000 ms/);
    }

    assert.match(first.leaves.error, /its process ended \(code 0\)/);
    assert.equal(first.stuck.ok, true);
    assert.deepEqual((await srv.api('api/x/stuck/')).body, { up: true });

    // a throw nobody caught, after its start: that plugin is off, said; the board and the others are up
    const off = async name => {
      const now = await look();

      return now[name].ok ? null : now[name];
    };

    assert.match((await waitFor(() => off('late'), { what: 'the late throw' })).error, /late throw$/);

    assert.match((await waitFor(() => off('reject'), { what: 'the rejection' })).error, /unheard/);
    assert.equal((await srv.api('api/x/late/')).status, 404);

    // a route that holds its thread: the request is answered once its process is ended, the board meanwhile at hand
    const spin = srv.api('api/x/stuck/spin');

    assert.equal((await srv.api('api/alive')).ok, true);
    const held = await spin;

    assert.equal(held.status, 500);
    assert.match(held.body.error, /answered nothing for 3 s/);
    assert.equal((await off('stuck')).pid, null);
    assert.equal((await srv.api('api/sessions')).status, 200, 'the board serves on');
  } finally {
    await srv.stop();
  }

  await waitFor(() => pids.every(pid => !alive(pid)), { what: "the plugins' processes gone with the board" });
});

test('plugins: a thread held goes with a board that was killed', { timeout: 30_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));

  plugin(
    join(plugs, 'stuck'),
    { name: 'stuck', api: 8, server: 'server.mjs' },
    {
      'server.mjs': 'export const start = ctx => ctx.route(() => { for (;;); });\n',
    },
  );

  const dir = tmpDir('peix-');

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir, env: { PLUGIN_BEAT_MS: '60000' } });

  try {
    const [{ pid }] = (await srv.api('api/plugins')).body.entries[0].plugins;

    srv.api('api/x/stuck/').catch(() => {});
    await sleep(400); // its thread held by now
    assert.equal(alive(pid), true);
    srv.proc.kill('SIGKILL');
    await waitFor(() => !alive(pid), { what: 'the held process gone' });
  } finally {
    await srv.stop();
  }
});

test('plugins: started again, one has the words of the chats read before it', { timeout: 30_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const claudeDir = tmpDir('peix-plugfix-');
  const dir = tmpDir('peix-');

  plugin(join(plugs, 'hello'), { name: 'hello', api: 8, server: 'server.mjs' }, { 'server.mjs': HELLO_SERVER });

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [
    { cwd: realpathSync(tmpDir('peix-plugcwd-')), prompt: 'what broke in HELLO-42?', reply: 'HELLO-7' },
  ]);

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir, claudeDir });
  const pid = async () => (await srv.api('api/x/hello/env')).body.pid;

  const ids = async () =>
    (await srv.api('api/sessions')).body.sessions.find(entry => entry.id === chat.id).x?.hello?.ids.join();

  try {
    await waitFor(ids, { what: 'the words on the summary' });
    const was = await pid();

    assert.equal((await srv.post('api/plugins/restart', { dir: join(plugs, 'hello') })).status, 200);
    assert.notEqual(await pid(), was);
    await waitFor(async () => (await ids()) === 'HELLO-42,HELLO-7', { what: 'the words the boot read' });
  } finally {
    await srv.stop();
  }
});

// The boot reads the chats while its plugins start (2026-12-26): one that takes longer than the reading is told every word
// of it, the first of a long chat too, not the last of each alone, as one started later is.
test('plugins: one that comes up after the chats were read has every word of them', { timeout: 30_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const claudeDir = tmpDir('peix-plugfix-');
  const dir = tmpDir('peix-');
  const cwd = realpathSync(tmpDir('peix-plugcwd-'));
  const at = new Date(Date.now() - 3600_000);

  plugin(
    join(plugs, 'hello'),
    { name: 'hello', api: 8, server: 'server.mjs' },
    {
      'server.mjs': `await new Promise(resolve => setTimeout(resolve, 700));
${HELLO_SERVER.replace(
  "path === '/ping'",
  "path === '/seen') return { body: { seen } };\n    if (path === '/ping'",
).replace(
  'export function start(ctx) {',
  'let seen;\nexport async function start(ctx) {\n  seen = (await ctx.chats()).length;',
)}`,
    },
  );

  const {
    chats: [chat],
  } = makeFixture(claudeDir, [
    {
      cwd,
      prompt: 'what broke in HELLO-42?',
      reply: 'HELLO-7',
      lines: id =>
        Array.from({ length: 200 }, (_, index) =>
          replyLines({ id, cwd, text: index === 199 ? 'HELLO-9' : `step ${index}`, at }),
        ).flat(),
    },
    { cwd, prompt: 'hi', reply: 'Hi.' },
  ]);

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir, claudeDir });

  const ids = async () =>
    (await srv.api('api/sessions')).body.sessions.find(entry => entry.id === chat.id).x?.hello?.ids.join();

  try {
    assert.equal((await srv.api('api/x/hello/seen')).body.seen, 2, 'both chats were read before it was up');
    await waitFor(async () => (await ids()) === 'HELLO-42,HELLO-7,HELLO-9', { what: 'its first words and its last' });

    // started again, once the boot is over: the last words alone are kept
    await srv.post('api/plugins/restart', { dir: join(plugs, 'hello') });
    await waitFor(async () => (await ids()) === 'HELLO-9', { what: 'the last ones, kept' });
  } finally {
    await srv.stop();
  }
});

// With no plugin named the words are let go as they are read (noteText): the first one added found nothing on the cards
// there, till each chat spoke again or the board restarted (2026-12-26).
test('plugins: the first one a running board is given has the words said before it', { timeout: 60_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const claudeDir = tmpDir('peix-plugfix-');
  const dir = tmpDir('peix-');
  const cwd = realpathSync(tmpDir('peix-plugcwd-'));
  const at = new Date(Date.now() - 3600_000);

  plugin(join(plugs, 'hello'), { name: 'hello', api: 8, server: 'server.mjs' }, { 'server.mjs': HELLO_SERVER });

  const {
    chats: [chat, long],
  } = makeFixture(claudeDir, [
    { cwd, prompt: 'what broke in HELLO-42?', reply: 'HELLO-7' },
    {
      cwd,
      prompt: 'and HELLO-43?',
      reply: 'HELLO-8',
      lines: id => toolLines({ id, cwd, name: 'Bash', input: { command: 'cat' }, result: 'x'.repeat(40_000), at }),
    },
  ]);

  const srv = await startTestServer({ dir, claudeDir, env: { TAIL_BYTES: '8192' } }); // less than the last result
  const setup = named => writeFileSync(join(dir, 'config.json'), JSON.stringify(named ? { plugins: [plugs] } : {}));

  const says = text =>
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd, text, at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const read = async () => (await srv.api('api/sessions')).body.sessions;
  const ids = async id => (await read()).find(entry => entry.id === id).x?.hello?.ids.join();

  try {
    says('HELLO-9 too');
    await waitFor(async () => /HELLO-9/.test(JSON.stringify(await read())), { what: 'a reply before any plugin' });
    setup(true);
    await waitFor(async () => (await ids(chat.id)) === 'HELLO-42,HELLO-7,HELLO-9', { what: 'all its words' });

    await waitFor(async () => (await ids(long.id)) === 'HELLO-43,HELLO-8', {
      what: 'a long chat’s, past its last result',
    });

    // off the setup, a word missed, and named again
    setup(false);
    await waitFor(async () => (await srv.api('api/x/hello/env')).status === 404, { what: 'it gone' });
    says('and HELLO-10');
    await waitFor(async () => /HELLO-10/.test(JSON.stringify(await read())), { what: 'a reply meanwhile' });
    setup(true);

    await waitFor(async () => (await ids(chat.id)) === 'HELLO-42,HELLO-7,HELLO-9,HELLO-10', {
      what: 'the one said meanwhile, too',
    });
  } finally {
    await srv.stop();
  }
});

test('plugins: none named, none loaded and nothing in the page', { timeout: 30_000 }, async () => {
  const srv = await startTestServer();

  try {
    assert.deepEqual((await srv.api('api/plugins')).body, {
      api: PLUGIN_API,
      apiMin: PLUGIN_API_MIN,
      asking: null,
      auto: false,
      entries: [],
    });

    const html = await (await fetch(srv.url, { headers: { 'x-peix-key': srv.key } })).text();

    assert.ok(!html.includes('<style data-plugin='));
    assert.ok(!html.includes('plugin’s page'));
    assert.ok(!html.includes('<meta name="peix-plugins"'));
  } finally {
    await srv.stop();
  }
});

test('plugins: its own socket, a stream and an upgrade passed through, keyed', { timeout: 30_000 }, async () => {
  const plugs = realpathSync(tmpDir('peix-plugs-'));

  plugin(
    join(plugs, 'own'),
    { name: 'own', api: 8, server: 'server.mjs' },
    {
      'server.mjs': `import { createServer } from 'node:http';
export const start = ctx => new Promise(up => {
  const server = createServer((req, res) => {
    if (req.url.startsWith('/stream')) {
      res.writeHead(200, { 'content-type': 'text/plain', 'set-cookie': 'a=b' });
      res.write('one ');
      setTimeout(() => res.end('two ' + JSON.stringify([req.url, req.headers['x-peix-key'] ?? null, req.headers.cookie ?? null])), 200);
      return;
    }
    res.writeHead(404).end();
  });
  server.on('upgrade', (req, socket) => {
    socket.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: echo\\r\\nConnection: Upgrade\\r\\n\\r\\n');
    socket.write(req.url + '|');
    socket.on('data', data => socket.write(data));
  });
  server.listen(ctx.socketPath, up);
});\n`,
    },
  );

  const dir = tmpDir('peix-');

  writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins: [plugs] }));
  const srv = await startTestServer({ dir });

  try {
    const res = await fetch(`${srv.url}x/own/stream?n=1&key=${srv.key}`, { headers: { cookie: 'mine=1' } });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('set-cookie'), null, 'no cookie of its own comes back');

    assert.equal(
      await res.text(),
      'one two ["/stream?n=1",null,null]',
      'streamed, its query without the key, nothing of the board’s',
    );

    assert.equal((await fetch(`${srv.url}x/own/stream`)).status, 401, 'no key, no answer');
    assert.equal((await srv.api('x/nobody/stream')).status, 404);

    // an upgrade: piped both ways, keyed
    const said = await new Promise((done, fail) => {
      const port = Number(new URL(srv.url).port);
      const sock = connect(port, '127.0.0.1');
      let got = '';

      sock.on('error', fail);

      sock.on('data', data => {
        got += data;
        if (got.includes('ping')) {
          sock.destroy();
          done(got);
        } else if (got.includes('|')) sock.write('ping');
      });

      sock.write(
        `GET /x/own/live?key=${srv.key} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: echo\r\n\r\n`,
      );
    });

    assert.match(said, /^HTTP\/1\.1 101 Switching Protocols/);
    assert.match(said, /\/live\|ping$/);
  } finally {
    await srv.stop();
  }
});
