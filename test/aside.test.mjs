// A page, a PDF or a video beside the chat (server/aside.mjs): from a listener that is not the board's, under a name
// nobody can guess, the file and what a page is made of beside it, and nothing else; boxed and shut in by its headers
// until the internet is allowed it. What those headers hold back, a browser says: scripts/scenarios/file-aside.mjs.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { dirname, join } from 'node:path';
import { asideOf, newSession } from '../server.mjs';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const root = realpathSync(tmpDir('peix-aside-'));
const repo = join(root, 'storefront');

/** @param {string} path @param {string | Buffer} [text] */
const put = (path, text = `${path}\n`) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
};

const page = join(repo, 'report', 'index.html');
const session = Object.assign(newSession('aside', put(join(root, 'chat.jsonl'), '{}\n')), { cwd: repo });

before(() => {
  put(page, '<h1>Report</h1>');
  put(join(repo, 'report/assets/app.js'), 'run();');
  put(join(repo, 'report/.env'), 'TOKEN=x');
  put(join(repo, 'report/data.json'), '{"secret":1}');
  put(join(repo, 'report/.git/x.js'), 'x');
  put(join(repo, 'src/a.js'), 'const a = 1;');
  put(join(repo, 'report/film.mp4'), Buffer.from('0123456789'));
  put(join(repo, 'report/paper.pdf'), '%PDF-1.4');
  put(join(root, 'elsewhere.js'), 'out();');
  symlinkSync(join(root, 'elsewhere.js'), join(repo, 'report', 'way-out.js'));
});

const chrome = version =>
  `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version}.0.0.0 Safari/537.36`;

const CHROME = chrome(152);
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';

const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

const get = async (url, headers = {}) => {
  const said = await fetch(url, { headers: { 'user-agent': CHROME, ...headers } });

  return { status: said.status, text: await said.text(), at: name => said.headers.get(name) };
};

test('a page: the frame round it is ours, its own policy names its address alone', async () => {
  const { url } = await asideOf({ session, path: page });

  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[\w-]{32}\/$/);
  const outer = await get(url);

  assert.match(outer.text, /<iframe src="f\/index\.html"[^>]* sandbox="allow-scripts" /);
  assert.match(outer.at('content-security-policy'), new RegExp(`frame-src ${url}f/$`));
  const inner = await get(`${url}f/index.html`);
  const policy = inner.at('content-security-policy');

  assert.equal(inner.text, '<h1>Report</h1>');
  assert.match(policy, /^default-src 'none';/);
  assert.match(policy, /sandbox allow-scripts;/);
  assert.match(policy, /form-action 'none'/);
  assert.ok(!/https?:\/\/(?!127\.0\.0\.1:)|\*/.test(policy), 'no other address in it');
  assert.equal(inner.at('referrer-policy'), 'no-referrer');
  assert.equal(inner.at('access-control-allow-origin'), null);
});

test('where nothing shuts WebRTC, a page’s scripts wait for the internet to be allowed', async () => {
  const sandboxed = async (given, agent) => {
    const { url } = await asideOf({ session, path: page, ...given });
    const outer = await get(url, { 'user-agent': agent });
    const inner = await get(`${url}f/index.html`, { 'user-agent': agent });
    const frame = / sandbox="allow-scripts/.test(outer.text);

    assert.match(outer.text, / sandbox="/, 'boxed either way');
    assert.match(inner.at('content-security-policy'), /; sandbox\b/);

    assert.equal(
      /sandbox allow-scripts/.test(inner.at('content-security-policy')),
      frame,
      'the frame and the page agree',
    );

    return frame;
  };

  for (const agent of [FIREFOX, SAFARI, chrome(151), chrome(99), '']) {
    assert.equal(await sandboxed({}, agent), false, agent);
    assert.equal(await sandboxed({ net: true }, agent), true, `allowed: ${agent}`);
  }

  assert.equal(await sandboxed({}, CHROME), true, 'Chrome is told by a header');
  assert.equal(await sandboxed({ app: true }, SAFARI), true, 'the app’s own view has none');
  assert.equal(await sandboxed({ app: 'yes' }, SAFARI), false);
});

test('what sits beside it, of what a page is made of, and never to read', async () => {
  const { url } = await asideOf({ session, path: page });
  const script = await get(`${url}f/assets/app.js`, { 'sec-fetch-dest': 'script' });

  assert.deepEqual([script.status, script.at('content-type')], [200, 'text/javascript; charset=utf-8']);
  assert.equal(script.at('access-control-allow-origin'), '*', 'a module of a page with no origin');

  assert.equal(
    (await get(`${url}f/assets/app.js`, { 'sec-fetch-dest': 'empty' })).at('access-control-allow-origin'),
    null,
  );

  for (const path of [
    '.env',
    'data.json',
    '.git/x.js',
    'way-out.js',
    '..%2Fsrc%2Fa.js',
    '%2e%2e/src/a.js',
    'gone.js',
    '',
  ]) {
    assert.equal((await get(`${url}f/${path}`)).status, 404, path);
  }
});

test('a name is guessed by nobody, ends when it is let go, and answers to this address alone', async () => {
  const { url } = await asideOf({ session, path: page });

  assert.equal((await get(url.replace(/[\w-]{32}/, 'A'.repeat(32)))).status, 404);
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);

  const status = await new Promise((done, fail) => {
    request(url, { headers: { host: 'acme.example' } }, res => done(res.resume().statusCode))
      .on('error', fail)
      .end();
  });

  assert.equal(status, 404, 'another name pointed at this Mac');
  const next = await asideOf({ session, path: page, net: true, was: url });

  assert.equal((await get(url)).status, 404, 'the one before it has ended');
  const policy = (await get(`${next.url}f/index.html`)).at('content-security-policy');

  assert.match(policy, /default-src \*/, 'the internet, once allowed');
  assert.match(policy, /sandbox allow-scripts/, 'boxed all the same');
  assert.deepEqual(await asideOf({ session, path: null, was: next.url }), { url: null });
  assert.equal((await get(next.url)).status, 404);
});

test('a video by its parts, a PDF as itself; no other kind, nor a file the chat may not see', async () => {
  const film = await asideOf({ session, path: join(repo, 'report/film.mp4') });

  assert.match((await get(film.url)).text, /<video src="f\/film\.mp4" controls/);
  const part = await get(`${film.url}f/film.mp4`, { range: 'bytes=2-4' });

  assert.deepEqual([part.status, part.text, part.at('content-range')], [206, '234', 'bytes 2-4/10']);
  assert.equal((await get(`${film.url}f/film.mp4`, { range: 'bytes=-3' })).text, '789');
  assert.equal((await get(`${film.url}f/film.mp4`, { range: 'bytes=20-' })).status, 416);
  const paper = await asideOf({ session, path: join(repo, 'report/paper.pdf') });

  assert.equal((await get(paper.url)).at('content-type'), 'application/pdf');
  await asideOf({ session, path: null, was: paper.url });
  assert.equal((await get(paper.url)).status, 404, 'its name ends too');

  /** @type {[string, number][]} */
  const refused = [
    [join(repo, 'src/a.js'), 415],
    [put(join(root, 'other.html')), 403],
    [join(repo, 'none.html'), 404],
  ];

  for (const [path, status] of refused) {
    await assert.rejects(asideOf({ session, path }), (/** @type {any} */ error) => error.status === status, path);
  }
});

test('asked for over the board’s own address, answered from another', async () => {
  const { dir, chats } = makeFixture(join(root, 'claude'), [
    { cwd: repo, title: 'A', prompt: 'hi', reply: 'ok', at: new Date() },
  ]);

  const srv = await startTestServer({ claudeDir: dir });

  try {
    const said = await srv.post(`api/sessions/${chats[0].id}/aside`, { path: page });

    assert.equal(said.status, 200);
    assert.notEqual(new URL(said.body.url).port, new URL(srv.url).port);
    assert.equal((await get(said.body.url)).status, 200);
    assert.ok(!(await get(said.body.url)).text.includes(srv.key));

    // one outside the chat's folder, only once the box offered it: the page's word for it is none
    const outside = put(join(root, 'invoice.pdf'));

    assert.equal((await srv.post(`api/sessions/${chats[0].id}/aside`, { path: outside, picked: true })).status, 403);
    await srv.api(`api/sessions/${chats[0].id}/named-files?q=${encodeURIComponent(outside)}`);
    assert.equal((await srv.post(`api/sessions/${chats[0].id}/aside`, { path: outside })).status, 200);
  } finally {
    await srv.stop();
  }
});

after(() => rmSync(root, { recursive: true, force: true }));
