// A schedule from before the board kept them, in a chat whose Claude has ended (2026-12-31, server/wakes-kept.mjs).
// What this checks: its card says it was set to wake, its foot asks with two answers that fit; Wake it then puts its next
// time on the card and takes the row away; Let it go takes both. That nothing runs by itself is wakes-kept.test.mjs's.
import { appendFileSync } from 'node:fs';
import { toolLines } from '../fixture.mjs';

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { REGISTRY_POLL_MS: '300', WAKE_OFF_MS: '500' },
};

export default async function (ctx) {
  const { assert } = ctx;
  const row = `document.querySelector('#waitline')`;
  const words = `${row}.innerText.replace(/\\s+/g, ' ').trim()`;
  const press = act => ctx.evaluate(`${row}.querySelector('[data-foot="${act}"]').click()`);
  const out = [];

  for (const [index, { id, cwd, file }] of ctx.fixture.chats.slice(0, 2).entries()) {
    const lines = toolLines({
      id,
      cwd,
      name: 'CronCreate',
      input: { cron: '7 * * * *', prompt: 'look at the cost report and say what grew' },
      result: `Scheduled recurring job ab12cd3${index}. Session-only.`,
      toolUseResult: { id: `ab12cd3${index}`, recurring: true, durable: false },
      at: new Date(Date.now() - 2 * 86_400_000),
    });

    appendFileSync(file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  }

  for (const [index, act] of ['wakekeep', 'wakeleave'].entries()) {
    const { id } = ctx.fixture.chats[index];
    const mark = `document.querySelector('#slist > .card[data-id="${id}"] .wkheld')`;

    await ctx.waitFor(`${mark}?.textContent === 'was set to wake'`, { what: 'its card to say it' });
    await ctx.openChat(id);

    await ctx.waitFor(
      `/^Was set to wake look at the cost report .+ · next .+ Wake it then Let it go$/.test(${words})`,
      {
        what: 'its foot to ask',
      },
    );

    await ctx.settle();

    out.push(
      await ctx.evaluate(
        `({ said: ${words}, fits: [...${row}.querySelectorAll('button')].every(one => one.scrollWidth <= one.clientWidth + 1), high: ${row}.offsetHeight })`,
      ),
    );

    assert.equal(out.at(-1).fits, true);
    await ctx.shot(`asks-${index}`);
    await press(act);
    await ctx.waitFor(`${row}.hidden`, { what: 'the row gone' });

    await ctx.waitFor(act === 'wakekeep' ? `/^wakes /.test(${mark}?.textContent)` : `!${mark}`, {
      what: 'its card as you said',
    });
  }

  return out;
}
