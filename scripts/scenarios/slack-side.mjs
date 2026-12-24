// A Slack link pressed (2026-12-24), with the app's bridge faked: Slack's own page on a tab of the chat, called Slack,
// at the workspace's address till its team's id is known; where the client lands says it, once, and the thread asked for
// is opened by it. A second thread opens in the same tab, by the id; the one it is at already loads nothing. ⌥ is Slack's
// app; Settings › Slack turns the two round. A sign-in's links from one Slack host to another stay in the board while
// links open there, and other pages go where they went.
import { existsSync, readFileSync } from 'node:fs';
import { tsOf } from '../fakes/slackwords.mjs';
import { makeFixture } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

const channel = 'C0PAYMENTS1';

export default async function (ctx) {
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  const at = new Date(Date.now() - 3_600_000);
  const stamps = [tsOf(at), tsOf(new Date(at.getTime() + 60_000))];
  const [first, second] = stamps.map(ts => `https://acme.slack.com/archives/${channel}/p${ts.replace('.', '')}`);
  const threads = stamps.map(ts => `https://app.slack.com/client/T0ACME0001/${channel}/thread/${channel}-${ts}`);

  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    { cwd: process.cwd(), at: new Date(), title: 'Refunds', prompt: `check ${first} and ${second}`, reply: 'On it' },
  ]);

  await ctx.evaluate(`location.reload()`);

  await ctx.waitFor(`window.__posts && !!window.peix?.session('${chat.id}')`, {
    what: 'the board again, with the bridge',
  });

  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.waitFor(`window.peix.session('${chat.id}').slack?.length === 2`, { what: 'its threads' });
  await ctx.openChat(chat.id);

  const press = (index, alt = false) =>
    ctx.evaluate(
      `document.querySelectorAll('#log .msg .text a[href*="slack.com"]')[${index}].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: ${alt} }))`,
    );

  const tabs = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('.ptabs .ptab')].map(tab => tab.dataset.tab).filter(key => key.startsWith('gh'))`,
    );

  const went = () =>
    ctx.evaluate(`window.__posts.filter(post => post.type === 'nav' && post.what === 'go').map(post => post.url)`);

  const app = () =>
    existsSync(log)
      ? readFileSync(log, 'utf8')
          .trim()
          .split('\n')
          .map(line => JSON.parse(line))
      : [];

  const log = ctx.server.env.FAKE_MACOPEN_LOG;

  // the first time: no team's id yet
  await press(0);
  const start = `https://acme.slack.com/messages/${channel}/p${stamps[0].replace('.', '')}`;

  await ctx.waitFor(`document.querySelector('.ptab[data-tab="gh:${start}"]')`, { what: 'its tab' });
  ctx.assert.deepEqual(await went(), []);
  await ctx.settle();
  await ctx.shot('1-side');

  // signing in, then the client: its id, and the thread
  const say = url => ctx.evaluate(`window.peixPaneUrl(${JSON.stringify(`gh:${start}`)}, ${JSON.stringify(url)})`);

  await say('https://slack.com/signin?redir=x');
  ctx.assert.deepEqual(await went(), []);
  await say(`https://app.slack.com/client/T0ACME0001/${channel}`);
  ctx.assert.deepEqual(await went(), [threads[0]]);
  await say(threads[0]);

  // the same thread again loads nothing; another opens in the same tab
  await press(0);
  await press(1);
  ctx.assert.deepEqual(await went(), threads);
  ctx.assert.deepEqual(await tabs(), [`gh:${start}`], 'one tab');
  ctx.assert.deepEqual(app(), []);

  // ⌥: Slack's app
  await press(0, true);
  await ctx.waitFor(`true`);
  for (let tries = 0; !app().length && tries < 50; tries++) await new Promise(done => setTimeout(done, 40));
  ctx.assert.deepEqual(app(), [['-a', 'Slack', first]]);
  ctx.assert.equal((await went()).length, 2);

  // which links stay
  const out = url => ctx.evaluate(`window.peixLinkOut(${JSON.stringify(url)})`);

  await ctx.evaluate(`document.querySelector('#pagesPick [data-out="1"]').click()`);
  ctx.assert.deepEqual([await out('https://acme.slack.com/sso'), await out('https://notslack.com/')], [false, true]);

  // the other way round
  await ctx.evaluate(`document.querySelector('#slackOpenPick [data-open="app"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#slackOpenPick [data-open="app"]').getAttribute('aria-checked') === 'true'`,
    {
      what: 'the pick',
    },
  );

  ctx.assert.equal(await out('https://acme.slack.com/sso'), true);
  await press(1);
  for (let tries = 0; app().length < 2 && tries < 50; tries++) await new Promise(done => setTimeout(done, 40));
  ctx.assert.deepEqual(app()[1], ['-a', 'Slack', second]);
  await ctx.cmd('Comma');
  await ctx.evaluate(`document.querySelector('#stSlack').click()`);
  await ctx.settle();
  await ctx.shot('2-settings');

  return { went: await went(), app: app() };
}
