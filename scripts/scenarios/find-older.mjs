// ⌘F in a chat longer than the page has of it (2026-12-21). What this checks: the count is the whole chat's; stepping past
// the oldest match here brings the older part, drawn on top with what is in sight where it was, a day said once where the
// two meet; the first comes round to the newest only once nothing older is left; and a word that is nowhere in what is
// here is gone to by itself.
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chatLines, makeFixture } from '../fixture.mjs';
import { waitFor } from '../../lib/testserver.mjs';

const HOUR = 3_600_000;
const cwd = realpathSync(tmpdir());

const turns = id =>
  Array.from({ length: 400 }, (_, turn) =>
    chatLines({
      id,
      cwd,
      at: new Date(Date.now() - (420 - turn) * 0.2 * HOUR),
      prompt: turn === 7 ? 'The very first penguin' : `Question ${turn}`,
      reply: turn % 90 === 30 ? `Turn ${turn}: the payment is **tried again**, a retry.` : `Turn ${turn}: nothing.`,
    }),
  ).flat();

export const meta = { server: true, fixture: 'auto', env: { MAX_ENTRIES: '60' } };

export default async function (ctx) {
  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'A long one',
      prompt: 'Start',
      reply: 'Started.',
      at: new Date(Date.now() - 90 * HOUR),
      lines: turns,
    },
  ]);

  const out = {};

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const now = [...(CSS.highlights.get('findnow') || [])][0]?.startContainer.parentElement.closest('.msg');
          const log = document.querySelector('#log');
          const days = [...log.querySelectorAll('.sysline.day')].map(line => line.textContent);
          const [at, box] = [now, log].map(el => el?.getBoundingClientRect());
          return {
            count: document.querySelector('.fnum').textContent, said: now?.textContent.match(/(Turn|very first) \\w+/)?.[0] || null,
            seen: !!at && at.top > box.top && at.bottom < box.bottom, msgs: log.querySelectorAll('.msg').length,
            twice: days.some((day, index) => day === days[index - 1]), top: log.querySelector('.msg').textContent.match(/Question \\d+|Start/)?.[0],
          };
        })())`,
      )
      .then(JSON.parse);

  const step = async (shiftKey = false) => {
    await ctx.evaluate(
      `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: ${shiftKey}, bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(`document.querySelector('.fnum').textContent !== '…'`, { what: 'the older part' });
  };

  await ctx.waitFor(`window.peix.session('${chat.id}')`, { what: 'the chat on the board' });
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length === 60`, { what: 'the end of the chat' });
  await ctx.cmd('KeyF');
  await ctx.fill('.fbox input', 'retry');
  await ctx.waitFor(`document.querySelector('.fnum').textContent === '1 of 5'`, { what: 'the whole chat counted' });
  out.first = await look();
  ctx.assert.equal(out.first.msgs, 60, 'nothing fetched yet');
  ctx.assert.equal(out.first.said, 'Turn 390');

  await step();
  out.second = await look();
  ctx.assert.deepEqual([out.second.count, out.second.said, out.second.seen], ['2 of 5', 'Turn 300', true]);
  ctx.assert.ok(out.second.msgs > 180 && out.second.msgs < 400, `the part it is in, no more (${out.second.msgs})`);
  ctx.assert.equal(out.second.twice, false, 'no day said twice');

  await step(true);
  await step(true);
  ctx.assert.equal((await look()).said, 'Turn 390', '⇧⏎ on the newest stays: older ones are not all here');

  for (const said of ['Turn 300', 'Turn 210', 'Turn 120', 'Turn 30']) {
    await step();
    const now = await look();

    ctx.assert.deepEqual([now.said, now.seen], [said, true]);
  }

  ctx.assert.equal((await look()).count, '5 of 5');
  await step();
  ctx.assert.equal((await look()).count, '1 of 5', 'nothing older left: round to the newest');

  // drawn on upwards as it would have been at once
  const drawn = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#log > *:not(.presence, .lognew)')].map(el => el.className.replace(/ in\\b/, '') + ' ' + el.textContent).join('\\n')`,
    );

  // the older part not searched, of a word that is not here and of one that is: said, and in the server's log
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length === 60`, { what: 'its end alone' });
  await ctx.cmd('KeyF');

  await ctx.evaluate(
    `window.fetchWas = window.fetch; window.fetch = (url, ...rest) => /\\/find\\?q=/.test(url) ? Promise.reject(new Error('no answer')) : window.fetchWas(url, ...rest); 0`,
  );

  await ctx.fill('.fbox input', 'penguin');
  await ctx.waitFor(`document.querySelector('.fnum').textContent === 'Search failed'`, { what: 'that it failed' });
  await ctx.shot('not-searched');
  await ctx.fill('.fbox input', 'retry');
  await ctx.waitFor(`document.querySelector('.fnum').textContent === '1 of 1+'`, { what: 'that there may be more' });

  await waitFor(() => /the page \(find\): a chat's older part was not searched: ./.test(ctx.server.logText()), {
    what: 'the log',
  });

  await ctx.evaluate(`window.fetch = window.fetchWas; 0`);

  // the only one of its kind, past what is here once the chat is opened afresh
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length === 60`, { what: 'the end of the chat again' });
  await ctx.cmd('KeyF');
  await ctx.fill('.fbox input', 'penguin');
  await ctx.waitFor(`document.querySelector('.fnum').textContent === '1 of 1'`, { what: 'the first of the chat' });
  await ctx.sleep(60);
  out.far = await look();
  ctx.assert.deepEqual([out.far.said, out.far.seen], ['very first penguin', true], 'gone to by itself');
  out.shot = await ctx.shot('far');
  ctx.assert.equal((await drawn()).split('\n').filter(line => /^sysline day/.test(line)).length > 1, true, 'its days');
  return out;
}
