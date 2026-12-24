// Slack's page in the pane (2026-12-24): its view says it is this Mac's Safari, by its version, and the board's, and no
// other page's does; in a half narrower than Slack's own least width the page is drawn smaller, so all of it is there,
// and at its size again in a wider one. `localhost` stands for Slack here (Pane.swift's isSlack, in the probe).
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

const AGENT = 'return navigator.userAgent';

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;

  await ctx.board();
  await ctx.openChat(plain.id);
  const other = ctx.solid('00ff00');
  const slack = ctx.solid('ff00ff').replace('127.0.0.1', 'localhost');

  const up = async url => {
    await ctx.link(url);
    const { key } = await ctx.halfOf(url);

    await waitFor(async () => (await ctx.win()).panes[key]?.up, { what: `${url} up` });

    await ctx.page(
      key,
      `await new Promise(done => document.readyState === 'complete' ? done() : addEventListener('load', done)); return true`,
    );

    return key;
  };

  const plainKey = await up(other);
  const slackKey = await up(slack);
  const agents = [await ctx.page(plainKey, AGENT), await ctx.page(slackKey, AGENT)];

  ctx.assert.doesNotMatch(agents[0], /Safari\/|peixAIrada/, 'another page: as it was');
  ctx.assert.match(agents[1], / Version\/\d+\.\d+ Safari\/605\.1\.15 peixAIrada\/\S+$/);

  const wide = () => ctx.page(slackKey, 'return innerWidth');
  const { w: width, h: height } = await ctx.win();

  await ctx.size(1000, 700);

  const least = await waitFor(async () => (pane => pane.w < 660 && pane)((await ctx.win()).panes[slackKey]), {
    what: 'a narrow half',
  });

  const narrow = await waitFor(async () => (seen => seen >= 660 && seen)(await wide()), {
    what: 'the page whole in it',
  });

  await ctx.size(width, height);
  return { agent: agents[1], half: least.w, narrow };
}
