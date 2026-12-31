// Jira tickets named in a chat (2026-10-08): which words are tickets (ticketsIn), the setup's site and login
// (cleanSetup), and end to end against a fake Jira — a key said in prose, a link, the branch; a key whose project the
// site has not got, never asked; one Jira has no issue for, never shown; the token kept apart from the setup file.
import { test } from 'node:test';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { makeFixture, replyLines } from '../scripts/fixture.mjs';
import { startFakeJira } from '../scripts/fakes/fakejira.mjs';

const tmp = tmpDir('peix-test-');

process.env.STATE_FILE = join(tmp, 'state.json');
process.env.CLAUDE_DIR = join(tmp, 'claude');
process.env.USAGE = 'off';
process.env.NOTIFY = 'off';
const { ticketsIn, cleanSetup } = await import('../server.mjs');

test('ticketsIn: keys in prose and in inline code, links with their URL; not in fenced code, nor glued to words', () => {
  const said = ticketsIn(
    'Fix ACME-12 and `OPS-7`, see https://acme.atlassian.net/browse/ACME-40 — not x-ACME-1, ACME-2b, nor\n```\nACME-99\n```\nbut feature/OPS-8 yes.',
  );

  assert.deepEqual(
    said.map(ticket => [ticket.key, ticket.url]),
    [
      ['ACME-12', null],
      ['OPS-7', null],
      ['ACME-40', 'https://acme.atlassian.net/browse/ACME-40'],
      ['OPS-8', null],
    ],
  );

  assert.deepEqual(
    ticketsIn('UTF-8, SHA-256 and GPT-4 look like keys').map(ticket => ticket.key),
    ['UTF-8', 'SHA-256', 'GPT-4'],
    "they look like keys — the site's projects say which are",
  );

  assert.deepEqual(
    ticketsIn('acme-12 is lower case, ACME-012 starts at 0').map(ticket => ticket.key),
    [],
  );
});

test('cleanSetup: a site as its origin and a login; http only on loopback; both empty is none', () => {
  assert.deepEqual(
    cleanSetup({ jira: { site: 'acme.atlassian.net/jira/your-work', email: ' me@acme.com ' } }, true).setup.jira,
    { site: 'https://acme.atlassian.net', email: 'me@acme.com' },
  );

  assert.deepEqual(cleanSetup({ jira: { site: 'http://127.0.0.1:9999', email: 'me@x.y' } }, true).setup.jira, {
    site: 'http://127.0.0.1:9999',
    email: 'me@x.y',
  });

  assert.match(cleanSetup({ jira: { site: 'http://acme.example', email: 'me@x.y' } }, true).error, /not a Jira site/);
  assert.match(cleanSetup({ jira: { site: 'acme.atlassian.net', email: 'me' } }, true).error, /not an email/);
  assert.equal(cleanSetup({ jira: { site: '', email: '' } }, true).setup.jira, null);
  assert.equal(cleanSetup({ jira: null }, true).setup.jira, null);
});

test('end to end: what Jira knows wears its status, what it does not is never shown', { timeout: 40_000 }, async () => {
  const jira = await startFakeJira({
    projects: ['ACME', 'OPS'],
    issues: {
      'ACME-12': {
        summary: 'Fees for the new market',
        status: 'In Progress',
        cat: 'indeterminate',
        type: 'Story',
        assignee: 'me',
      },
      'OPS-7': { summary: 'Rotate the keys', status: 'Done', cat: 'done', assignee: 'Ana' },
      'ACME-31': { summary: "The branch's own", status: 'To Do', cat: 'new' },
    },
  });

  const fx = makeFixture(tmpDir('peix-fx-'), [
    {
      cwd: process.cwd(),
      prompt: 'Pick up ACME-12 and OPS-7; UTF-8 is not one, ACME-404 is gone.',
      reply: 'On https://x.atlassian.net/browse/ACME-12 now.',
    },
  ]);

  const branched = makeFixture(fx.dir, [{ cwd: process.cwd(), prompt: 'carry on', reply: 'ok' }]).chats[0];

  // that chat's branch names its ticket
  const file = branched.file;

  const lines = readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line));

  for (const line of lines) if (line.gitBranch) line.gitBranch = 'feature/acme-31-the-branch';
  (await import('node:fs')).writeFileSync(file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  const srv = await startTestServer({ claudeDir: fx.dir, env: { JIRA_API_TOKEN: jira.token, PR_TTL_MS: '0' } });

  try {
    const chat = id =>
      srv.api('api/sessions').then(response => response.body.sessions.find(session => session.id === id));

    assert.deepEqual((await chat(fx.chats[0].id)).tickets, [], 'no site, no tickets');
    assert.equal(jira.bulk.length, 0, 'and nothing asked');

    const put = await srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jira: { site: jira.url, email: jira.email } }),
    });

    assert.equal(put.status, 200, JSON.stringify(put.body));
    await waitFor(async () => (await chat(fx.chats[0].id)).tickets.length === 2, { what: "the chat's two tickets" });
    const tickets = (await chat(fx.chats[0].id)).tickets;

    assert.deepEqual(
      tickets.map(ticket => [ticket.key, ticket.cat, ticket.status, ticket.summary]),
      [
        ['ACME-12', 'doing', 'In Progress', 'Fees for the new market'],
        ['OPS-7', 'done', 'Done', 'Rotate the keys'],
      ],
    );

    assert.equal(tickets[0].url, `${jira.url}/browse/ACME-12`, "the site's own link");

    assert.deepEqual(
      [tickets[0].assignee.name, tickets[0].assignee.me, tickets[1].assignee.me],
      ['Me Myself', true, false],
    );

    await waitFor(async () => (await chat(branched.id)).tickets[0]?.key === 'ACME-31', { what: "the branch's ticket" });
    assert.equal((await chat(branched.id)).tickets[0].branch, true);
    const asked = jira.bulk.flat();

    assert.ok(!asked.includes('UTF-8'), `a key whose project the site has not got is never asked: ${asked}`);
    assert.ok(asked.includes('ACME-404'));
    const info = (await srv.api('api/jira')).body;

    assert.deepEqual([info.site, info.token, info.me, info.error], [jira.url, 'env', 'Me Myself', null]);

    assert.equal(
      JSON.parse(readFileSync(join(srv.dir, 'config.json'), 'utf8')).jira.email,
      jira.email,
      'the site and login in the setup file…',
    );

    assert.ok(!readFileSync(join(srv.dir, 'config.json'), 'utf8').includes(jira.token), '…and never the token');
  } finally {
    await srv.stop();
    await jira.close();
  }
});

test(
  'the token from the Setup: kept apart (the keychain; a file in a test), and a wrong one said',
  { timeout: 30_000 },
  async () => {
    const jira = await startFakeJira({ issues: { 'ACME-1': { summary: 'one' } } });
    const srv = await startTestServer();

    try {
      const put = (path, body, method = 'PUT') =>
        srv.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

      assert.equal((await put('api/jira/token', { token: 'abc' })).status, 400, 'too short to be a token');

      assert.match(
        (await put('api/jira/token', { token: 'a-real-looking-token' })).body.error,
        /site and your email first/,
      );

      await put('api/config', { jira: { site: jira.url, email: jira.email } });
      let info = (await srv.api('api/jira')).body;

      assert.deepEqual([info.token, info.me], [null, null]);
      assert.match(info.error, /no API token/);
      info = (await put('api/jira/token', { token: 'wrong-token-1234' })).body;
      assert.deepEqual([info.token, info.me], ['file', null]);
      assert.match(info.error, /refused|authenticated/i, 'a token Jira refuses is said');
      info = (await put('api/jira/token', { token: jira.token })).body;
      assert.deepEqual([info.token, info.me, info.error], ['file', 'Me Myself', null]);
      assert.equal(readFileSync(join(srv.dir, 'jira-token'), 'utf8'), jira.token);
      // another site in the setup (2026-11-06): the token kept is the first site's, and goes nowhere else
      const auth = [];

      const other = createServer((req, res) => {
        auth.push(req.headers.authorization || null);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
      });

      await /** @type {Promise<void>} */ (new Promise(resolve => other.listen(0, '127.0.0.1', resolve)));

      try {
        await put('api/config', {
          jira: {
            site: `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (other.address()).port}`,
            email: jira.email,
          },
        });

        info = (await srv.api('api/jira')).body;
        assert.deepEqual([info.token, info.me], [null, null]);
        assert.match(info.error, /the token kept is for http:\/\/127\.0\.0\.1:\d+ — paste one for/);

        assert.ok(
          auth.every(authorization => authorization === null),
          `no token went to the other site: ${JSON.stringify(auth)}`,
        );

        await put('api/config', { jira: { site: jira.url, email: jira.email } });
        info = (await srv.api('api/jira')).body;
        assert.deepEqual([info.token, info.me, info.error], ['file', 'Me Myself', null], 'back on its own site');
      } finally {
        other.close();
      }

      info = (await srv.api('api/jira/token', { method: 'DELETE' })).body;
      assert.equal(info.token, null);
      assert.ok(!existsSync(join(srv.dir, 'jira-token')));
    } finally {
      await srv.stop();
      await jira.close();
    }
  },
);

/** What the page is told of Jira's refusal: its snapshot's `jira`. */
async function refused(srv) {
  const reader = (await fetch(`${srv.url}events?key=${srv.key}`)).body.getReader();
  const words = new TextDecoder();
  let said = '';

  while (!said.includes('\n\n')) said += words.decode((await reader.read()).value, { stream: true });
  await reader.cancel();
  return JSON.parse(/^data: (.*)$/m.exec(said)[1]).jira;
}

test(
  'a token whose year is over: said by itself, not a board with no tickets; a new one pasted, the word goes',
  { timeout: 30_000 },
  async () => {
    const jira = await startFakeJira({ issues: { 'ACME-12': { summary: 'Fees' } } });
    const fx = makeFixture(tmpDir('peix-fx-'), [{ cwd: process.cwd(), prompt: 'Pick up ACME-12.', reply: 'ok' }]);
    const dir = tmpDir('peix-');
    const old = jira.token;

    writeFileSync(join(dir, 'config.json'), JSON.stringify({ jira: { site: jira.url, email: jira.email } }));
    writeFileSync(join(dir, 'jira-token'), old);
    jira.token = 'the-token-made-since';
    const srv = await startTestServer({ dir, claudeDir: fx.dir });

    try {
      assert.match(await waitFor(() => refused(srv), { what: 'the refusal' }), /must be authenticated/);
      await putJson(srv, 'api/jira/token', { token: jira.token });
      await waitFor(async () => !(await refused(srv)), { what: 'the word gone' });

      await waitFor(
        async () => (await srv.api('api/sessions')).body.sessions[0].tickets[0]?.key === 'ACME-12' || null,
        { what: 'its ticket' },
      );
    } finally {
      await srv.stop();
      await jira.close();
    }
  },
);

const putJson = (srv, path, body) =>
  srv.api(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test(
  "no key is asked while the site's projects are not known, and a hand edit of anything but Jira asks nothing again (2026-10-14)",
  { timeout: 60_000 },
  async () => {
    const jira = await startFakeJira({
      projects: ['ACME'],
      issues: { 'ACME-12': { summary: 'Fees' } },
      delays: { '/rest/api/3/project/search': 4000 },
    });

    const fx = makeFixture(tmpDir('peix-fx-'), [{ cwd: process.cwd(), prompt: 'hello', reply: 'hi' }]);
    const fixtureChat = fx.chats[0];

    const srv = await startTestServer({ claudeDir: fx.dir, env: { JIRA_API_TOKEN: jira.token } });

    try {
      const chat = () =>
        srv.api('api/sessions').then(response => response.body.sessions.find(session => session.id === fixtureChat.id));

      assert.equal((await putJson(srv, 'api/config', { jira: { site: jira.url, email: jira.email } })).status, 200);
      await waitFor(() => jira.calls['/rest/api/3/project/search'] === 1, { what: 'the projects asked for' });

      appendFileSync(
        fixtureChat.file,
        `${replyLines({ id: fixtureChat.id, cwd: fixtureChat.cwd, text: 'UTF-8 is no ticket, ACME-12 is.' })
          .map(line => JSON.stringify(line))
          .join('\n')}\n`,
      );

      await waitFor(async () => (await chat()).tickets[0]?.key === 'ACME-12', {
        timeout: 30_000,
        what: 'ACME-12, once the projects are known',
      });

      assert.deepEqual(jira.bulk.flat(), ['ACME-12'], 'UTF-8 never asked: said while the projects were on their way');

      const conf = join(srv.dir, 'config.json');
      const was = JSON.parse(readFileSync(conf, 'utf8'));

      writeFileSync(conf, JSON.stringify({ ...was, projects: { widgets: { abbr: 'WG' } } }, null, 2));

      await waitFor(async () => (await srv.api('api/config')).body.projects?.widgets?.abbr === 'WG', {
        what: 'the hand edit read',
      });

      await sleep(600);

      assert.deepEqual(
        [jira.calls['/rest/api/3/project/search'], jira.bulk.length, (await chat()).tickets.length],
        [1, 1, 1],
        "a project's abbreviation is no new site: nothing forgotten, nothing asked again",
      );
    } finally {
      await srv.stop();
      await jira.close();
    }
  },
);

test(
  "answers asked of the site before a change of site are dropped, not taken for the new one's (2026-10-14)",
  { timeout: 60_000 },
  async () => {
    const old = await startFakeJira({
      projects: ['ACME'],
      issues: {},
      delays: { '/rest/api/3/issue/bulkfetch': 1500 },
    });

    // the new site's answer held past a registry poll (1.2 s): the poll's look while it is asked asks nothing again
    const now = await startFakeJira({
      projects: ['ACME'],
      issues: { 'ACME-12': { summary: 'From the new site' } },
      delays: { '/rest/api/3/project/search': 4000, '/rest/api/3/issue/bulkfetch': 1500 },
    });

    const fx = makeFixture(tmpDir('peix-fx-'), [{ cwd: process.cwd(), prompt: 'Pick up ACME-12.', reply: 'ok' }]);
    const srv = await startTestServer({ claudeDir: fx.dir, env: { JIRA_API_TOKEN: old.token } });

    try {
      const chat = () =>
        srv.api('api/sessions').then(response => response.body.sessions.find(session => session.id === fx.chats[0].id));

      await putJson(srv, 'api/config', { jira: { site: old.url, email: old.email } });
      await waitFor(() => old.calls['/rest/api/3/issue/bulkfetch'] === 1, { what: 'ACME-12 asked of the old site' });
      await putJson(srv, 'api/config', { jira: { site: now.url, email: now.email } }); // while its answer — no such issue — is on its way

      await waitFor(async () => (await chat()).tickets[0]?.summary === 'From the new site', {
        timeout: 30_000,
        what: "the new site's ACME-12",
      });

      await sleep(600); // a second ask follows the answer at once: none came
      assert.deepEqual(now.bulk.flat(), ['ACME-12'], 'the old site\'s "no such issue" kept it from nobody, asked once');
    } finally {
      await srv.stop();
      await old.close();
      await now.close();
    }
  },
);
