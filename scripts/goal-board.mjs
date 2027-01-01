// A board with a goal on it, for the goal's scenarios: a chat in a checkout, in its drawer, whose Claude lays the plan by the
// tool the board lends it. The Claude is the fake one, so its tools are called here, as the board's plugin in it does.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';
import { makeFixture, prLinkLine } from './fixture.mjs';

const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    env: {
      ...process.env,
      ...{ GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
      ...{ GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    },
  });

/** What a scenario's meta needs, and what makes its board. */
export function goalBoard({ env = {}, prefs = {} } = {}) {
  const dir = realpathSync(tmpDir('peix-goals-'));
  const files = { prs: join(dir, 'prs.json'), look: join(dir, 'look.txt') };
  let calls = 0;

  writeFileSync(files.prs, '{}');
  writeFileSync(files.look, 'It is under way.');

  const checkout = name => {
    const repo = join(dir, name);

    mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'remote', 'add', 'origin', `git@github.com:acme/${name}.git`);
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-qm', 'a');
    return repo;
  };

  return {
    meta: {
      ...{ server: true, fake: true, fixture: 'auto', prefs },
      env: {
        ...{ FAKE_LOOK: files.look, FAKEGH_PRS: files.prs, GOAL_PR_MS: '300', PR_WATCH_MS: '300', PR_TTL_MS: '1' },
        ...{ REGISTRY_POLL_MS: '300', GOAL_TICK_MS: '200', GOAL_SETTLE_MS: '400', GOAL_STUCK_MS: '60000', ...env },
      },
    },
    files,
    repos: { widgets: checkout('widgets'), gateway: checkout('gateway') },

    /** The main chat, its drawer up, and what its Claude and GitHub do. */
    async open(ctx, more = []) {
      const { widgets } = this.repos;

      const {
        chats: [main, ...others],
      } = makeFixture(ctx.fixture.dir, [
        { cwd: widgets, title: 'Limits per account', prompt: 'limits per account, one check', reply: 'Here is how.' },
        ...more,
      ]);

      const read = selector =>
        ctx.evaluate(
          `(document.querySelector(${JSON.stringify(selector)})?.innerText || '').replace(/\\s+/g, ' ').trim()`,
        );

      const click = async selector => {
        await ctx.waitFor(`document.querySelector(${JSON.stringify(selector)})`, { what: selector });
        await ctx.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
      };

      /** A box reads so. */
      const says = (selector, test, what) =>
        ctx.waitFor(
          `document.querySelector(${JSON.stringify(selector)})?.checkVisibility() && ${test}.test((document.querySelector(${JSON.stringify(selector)})?.innerText || '').replace(/\\s+/g, ' ').trim())`,
          { what, timeout: 12_000 },
        );

      /** Its turn over, its last word later than yours: the fake claude takes no words in the middle of one. */
      const rests = id =>
        ctx.waitFor(
          `(one => one.status === 'idle' && one.lastReplyAt > (one.lastUserAt || ''))(window.peix.session('${id}'))`,
          { what: `${id} at rest`, timeout: 12_000 },
        );

      const session = id => ctx.evaluate(`window.peix.session('${id}')`);

      await ctx.waitFor(`window.peix.session('${main.id}')`, { what: 'the main chat' });
      const drawer = await ctx.server.post(`api/sessions/${main.id}/terminal`, { cols: 100, rows: 30 });

      ctx.assert.equal(drawer.status, 201);

      /** A tool called by a chat's Claude. */
      const call = async (chat, tool, input) => {
        const id = await ctx.waitFor(`window.peix.session('${chat}')?.terminal?.id`, { what: `the drawer of ${chat}` });
        const at = { term: id, call: `toolu_${++calls}` };

        await ctx.server.post('api/tools/ask', { ...at, tool, chat, input });
        return (await ctx.server.post('api/tools/run', at)).body;
      };

      const goal = () => ctx.evaluate('window.peix.goals()[0]');

      /** Start pressed, on the plan as the page has it. */
      const start = async () => {
        // the tool's answer may come before the page hears of the goal
        const { id, planAt } = await ctx.waitFor('window.peix.goals()[0]', { what: 'the goal, planned' });

        ctx.assert.equal((await ctx.server.post(`api/goal/${id}/start`, { cut: [], planAt })).status, 200);
      };

      const prs = {};

      /** A PR a chat says it opened; `more`: what else GitHub says of it. */
      const pr = async (chat, repo, number, state = 'OPEN', more = {}) => {
        const url = `https://github.com/acme/${repo}/pull/${number}`;

        prs[`acme/${repo}#${number}`] = {
          ...{ state, title: `PR ${number}`, author: { login: 'me', __typename: 'User' } },
          ...more,
        };

        writeFileSync(files.prs, JSON.stringify(prs));

        if (state === 'OPEN') {
          appendFileSync((await session(chat)).file, `${JSON.stringify(prLinkLine({ id: chat, url }))}\n`);
        }
      };

      return { main, others, session, call, goal, start, pr, read, click, says, rests };
    },
  };
}

export const part = (title, more = {}) => ({ title, brief: `Do ${title}.`, done_when: 'its PR is merged', ...more });
