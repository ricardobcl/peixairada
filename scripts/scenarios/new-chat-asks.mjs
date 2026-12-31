// A new chat Claude Code asks about before it has a session (whether you trust its folder): no card, since nothing has
// registered, and its terminal, once left, was found nowhere. What this checks: a row at the top of the list says so
// while the question stands; Home leaves its terminal, and the row opens it again, after a reload too; answered, the row
// goes and the chat has its card, the open one; and a chat that asks nothing never has the row.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, tmpDir, waitFor } from '../../lib/testserver.mjs';

const asks = join(tmpDir('peix-trust-'), 'asks');

writeFileSync(asks, '');

export const meta = { server: true, fake: true, fixture: 'auto', env: { FAKE_TRUST: asks } };

export default async function (ctx) {
  const { assert } = ctx;
  const [, { cwd }] = ctx.fixture.chats;
  const row = `document.querySelector('#slist > .gborn')`;
  const cards = `document.querySelectorAll('#slist > .card').length`;
  const asked = async () => /Do you trust/.test(await ctx.screen(0));

  const enter = `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`;

  // ⌥⌘N, ⏎ on the project in view, ⏎ on ＋ new chat
  const start = async () => {
    await ctx.key('KeyN');

    await ctx.waitFor(`document.querySelector('#pick').open && document.querySelector('#picklist .pkrow.sel .cur')`, {
      what: 'the project in view',
    });

    await ctx.evaluate(enter);

    await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel')?.textContent.includes('new chat')`, {
      what: '＋ new chat',
    });

    await ctx.evaluate(enter);
  };

  await ctx.waitFor(`${cards} === 2`, { what: 'the two cards' });

  await ctx.evaluate(
    `(() => { const p = JSON.parse(localStorage.getItem('peixairada-prefs') || '{}'); p.project = ${JSON.stringify(cwd)}; localStorage.setItem('peixairada-prefs', JSON.stringify(p)); })()`,
  );

  await ctx.reload();
  await ctx.waitFor(`${cards} === 1`, { what: 'its folder in view' });
  await start();
  await waitFor(asked, { what: 'the question' });
  assert.equal(await ctx.evaluate(`!!${row}`), false, 'not as it starts');
  await ctx.waitFor(row, { what: 'the row', timeout: 8000 });
  assert.ok(await ctx.evaluate(`${row} === document.querySelector('#slist').firstElementChild`), 'over every lane');
  assert.match(await ctx.evaluate(`${row}.textContent`), /^New chat.+asks in its terminal$/);
  assert.ok(await ctx.evaluate(`${row}.classList.contains('on')`), 'lit: its terminal is the one on show');
  await ctx.settle();
  await ctx.shot('1-asks');

  await ctx.key('Digit0');

  await ctx.waitFor(`document.querySelector('#home .hhead') && document.querySelector('#term').hidden`, {
    what: 'home',
  });

  await ctx.waitFor(`!${row}.classList.contains('on')`, { what: 'the row, no longer lit' });
  await ctx.settle();
  await ctx.shot('2-home');

  await ctx.reload();
  await ctx.waitFor(row, { what: 'the row, after a reload' });
  await ctx.evaluate(`${row}.click()`);
  await waitFor(asked, { what: 'its terminal again' });

  rmSync(asks);
  await ctx.type('1');
  await ctx.waitFor(`!${row} && ${cards} === 2`, { what: 'answered: a card for a row', timeout: 15_000 });
  assert.ok(await ctx.evaluate(`!!document.querySelector('#slist > .card.active')`), 'the open one');

  assert.equal(existsSync(asks), false);
  await start();
  await ctx.waitFor(`${cards} === 3`, { what: 'one that asks nothing', timeout: 15_000 });
  await sleep(4500);
  assert.equal(await ctx.evaluate(`!!${row}`), false, 'no row for it');
}
