// The links of a chat (server/said-links.mjs): what its words name, by type, the last said first, each once; and nothing
// that is code, made up, or has a list of its own.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { makeFixture, replyLines, toolLines } from '../scripts/fixture.mjs';

const root = realpathSync(tmpDir('peix-links-'));
const repo = join(root, 'storefront');
const film = join(root, 'films', 'walkthrough.mp4');

mkdirSync(join(repo, 'src'), { recursive: true });
mkdirSync(join(root, 'films'));
for (const path of [join(repo, 'src', 'app.js'), join(repo, 'notes.local.md'), film]) writeFileSync(path, 'x\n');
writeFileSync(join(repo, '.gitignore'), '*.local.md\n');
execFileSync('git', ['-C', repo, 'init', '-q'], { stdio: 'pipe' });

const PLAN = 'https://claude.ai/artifact/14C1mhJxkpfi84wQBVgh6x';
const at = minute => new Date(Date.UTC(2026, 11, 30, 10, minute));

const made = new Map();
let server;

/** What a chat with these replies, a minute apart, is said to name. */
async function linksIn(
  replies,
  { prompt = 'go on', lines = /** @type {(id: string) => any[]} */ (() => []), config = {} } = {},
) {
  const dir = tmpDir('peix-links-chats-');

  const { chats } = makeFixture(dir, [
    {
      cwd: repo,
      prompt,
      reply: 'Yes.',
      at: at(0),
      lines: id => [
        ...replies.flatMap((text, index) => replyLines({ id, cwd: repo, text, at: at(index + 1) })),
        ...lines(id),
      ],
    },
  ]);

  server = await startTestServer({ claudeDir: dir });
  made.set(server, dir);
  const headers = { 'content-type': 'application/json' };

  await server.api('api/config', { method: 'PUT', headers, body: JSON.stringify(config) });
  const { status, body } = await server.api(`api/sessions/${chats[0].id}/links`);

  assert.equal(status, 200);
  return body.links;
}

after(async () => {
  for (const [srv, dir] of made) {
    await srv.stop();
    rmSync(dir, { recursive: true, force: true });
  }

  rmSync(root, { recursive: true, force: true });
});

const ends = dir => (dir.length > 32 ? `…/${dir.split('/').slice(-2).join('/')}` : dir); // a Linux's /tmp is short
const order = (links, row) => links.findIndex(link => link.title === row[1]);
const brief = links => links.map(link => [link.kind, link.title, link.sub]);

test('each by its type and its words, the last said first, and once', async () => {
  const links = await linksIn(
    [
      `[The road to 1.0](${PLAN}) is laid. See https://docs.stripe.com/refunds (the API's own words).`,
      `The film is at \`${film}\`, its notes in [the notes](${join(repo, 'notes.local.md')}), the code in \`src/app.js:12\`. All in \`${root}/films/\`, none in \`src/\`.`,
      'An issue: https://github.com/acme/widgets/issues/7. And [Refunds, how](https://www.notion.so/acme/Refunds-1).',
      `Here is the plan again: ${PLAN}#later`,
    ],
    { prompt: 'read https://en.wikipedia.org/wiki/Foo_(bar), please' },
  );

  assert.deepEqual(
    brief(links),
    [
      ['artifact', 'The road to 1.0', ''],
      ['github', 'acme/widgets/issues/7', ''],
      ['doc', 'Refunds, how', 'notion.so'],
      ['file', 'films', ends(root)],
      ['file', 'walkthrough.mp4', ends(join(root, 'films'))],
      ['file', 'notes.local.md', ends(repo)],
      ['repo', 'app.js', ends(join(repo, 'src'))],
      ['web', 'docs.stripe.com/refunds', ''],
      ['web', 'en.wikipedia.org/wiki/Foo_(bar)', ''],
    ].sort((left, right) => order(links, left) - order(links, right)),
  );

  assert.equal(links[0].at, at(4).toISOString(), 'said again, it is the newest');
  assert.equal(links[0].seen, `${PLAN}#later`, 'as it was said there');
  assert.equal(links.find(link => link.kind === 'repo').word, 'src/app.js:12', 'with its line');
  const times = links.map(link => link.at);

  assert.deepEqual(times, [...times].sort().reverse());
});

test('no code, nothing made up, no file that is not there, no PR or ticket twice', async () => {
  const links = await linksIn([
    '```sh\ncurl https://api.acme.dev/v1\ncat src/app.js\n```\nRun `npm test`, then `/api/sessions` and `src/gone.js`.',
    'Like https://example.com/x, http://127.0.0.1:${port}/ or https://acme.dev/[id].',
    'It is https://github.com/acme/widgets/pull/12, and its thread https://github.com/acme/widgets/pull/12#discussion_r1.',
  ]);

  assert.deepEqual(brief(links), []);
});

test('a Slack thread is among the threads, whichever form its workspace’s address has', async () => {
  const thread = '/archives/C0RATES01/p1797334385083489';
  const said = [`See https://acme.slack.com${thread} and https://acme.enterprise.slack.com${thread}.`];

  assert.deepEqual(brief(await linksIn(said, { config: { slack: {} } })), []);
});

test('an artifact published by a tool, by its title, with no word on it', async () => {
  const answer = JSON.stringify({ slug: 'x', title: 'Walkthrough, "the" storyboard', url: PLAN });

  const links = await linksIn([], {
    lines: id => [
      ...toolLines({
        id,
        cwd: repo,
        name: 'mcp__claude-artifacts__publish_files',
        input: { files: [] },
        result: answer,
        at: at(5),
      }),
      ...toolLines({
        id,
        cwd: repo,
        name: 'mcp__claude-artifacts__get_artifact',
        input: {},
        result: `{"title":"Not this","url":"https://claude.ai/artifact/99999999999"}`,
        at: at(6),
      }),
    ],
  });

  assert.deepEqual(brief(links), [['artifact', 'Walkthrough, "the" storyboard', '']]);
});
