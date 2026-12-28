// A press that answers under its block, in the transcript (2026-12-28; chat/answers.js). What this checks: the card stands
// after its block, a folded one's after its row, and stays when the messages are drawn again and when you come back to
// the chat; the button is Stop while it runs, Run again after, and a run again finds its box as it was left; a question
// first, where the offer has one, and the row picked handed on; ▾ has the way that runs nothing; what went wrong is said
// in the card; Stop and Put it away take it, and what it waited for is told; none of its words is Claude's: not a block's,
// not ⌘F's; a selection has no place for a card and goes beside, in a tab that waits for you where you left the chat
// meanwhile. Over the real Claude Code: answers-real.mjs.
import { chatLines, makeFixture } from '../fixture.mjs';

const QUERY = `select id, state
from ledger.entries
where state = 'pending';`;

const LONG = `select id,\n${Array.from({ length: 30 }, (_, nr) => `  field_${nr},`).join('\n')}\n  state\nfrom ledger.entries;`;
const fence = text => `\`\`\`sql\n${text}\n\`\`\``;

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const { assert } = ctx;
  const [two] = ctx.fixture.chats;
  const at = seconds => new Date(Date.now() - seconds * 1000);
  const { cwd } = two;

  const {
    chats: [one],
  } = makeFixture(ctx.fixture.dir, [
    {
      ...{ cwd, title: 'Stuck', prompt: 'why?', reply: `Before:\n\n${fence(QUERY)}`, at: at(600) },
      lines: id =>
        chatLines({
          ...{ id, cwd, prompt: 'and now?', at: at(300) },
          reply: `The stuck ones:\n\n${fence(QUERY)}\n\nThen all of it:\n\n${fence(LONG)}\n\nThat is all.`,
        }),
    },
  ]);

  await ctx.evaluate(`(() => {
    window.runs = [];
    window.opened = [];
    const acme = window.peix.ext.register('acme', {
      tabs: [{ kind: 'query', title: 'Query', mount: box => { box.textContent = 'a query tab'; } }],
      blocks: block => block.kind === 'sql' ? {
        label: block.text.includes('field_3') ? 'Run on orders…' : 'Run on orders · dev',
        first: block.text.includes('field_3') ? [{ id: 'dev', t: 'dev' }, { id: 'staging', t: 'staging', sub: 'this chat speaks of it' }] : undefined,
        fn: given => window.opened.push(given.text),
        answer: async (box, given, at) => {
          const run = { where: at.where, had: box.textContent, pick: given.pick, chat: at.chat.id, handle: !!at.handle.note };
          window.runs.push(run);
          window.before = given.before;
          at.signal.addEventListener('abort', () => (run.stopped = true));
          if (at.where === 'beside') {
            await new Promise(done => (window.finish = done));
            return acme.openTab(at.chat.id, 'query');
          }
          window.at = at;
          box.innerHTML = '<div style="padding:.6em .9em">reading</div>';
          await new Promise(done => (window.finish = done));
          if (window.fails) throw new Error('the database said no');
          box.innerHTML = '<div style="padding:.6em .9em">zebra ' + window.runs.length + '</div>';
        },
      } : null,
    });
  })()`);

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${one.id}"]')`, { what: 'the card' });
  await ctx.openChat(one.id);
  const button = nth => `[...document.querySelectorAll('#log .offgo')][${nth}]`;
  const says = nth => ctx.evaluate(`${button(nth)}.innerText.trim()`);

  await ctx.waitFor(`document.querySelectorAll('#log .offgo').length === 3`, { what: 'a button a query' });
  const ran = count => ctx.waitFor(`window.runs.length === ${count}`, { what: `run ${count}` });

  const words = text =>
    ctx.waitFor(`document.querySelector('#log .ansc')?.innerText.includes(${JSON.stringify(text)})`, { what: text });

  // run, and run again
  await ctx.evaluate(`${button(1)}.click()`);
  await words('reading');
  assert.equal(await says(1), 'Stop');
  await ctx.evaluate(`window.finish()`);
  await words('zebra 1');
  await ctx.waitFor(`${button(1)}.innerText.trim() === 'Run again'`, { what: 'the way to run it again' });
  await ctx.settle();
  await ctx.shot('1-answered');

  assert.deepEqual(
    await ctx.evaluate(`(el => [el.previousElementSibling.className, el.closest('.msg').innerText.includes('The stuck ones'),
      document.querySelectorAll('.ansc').length, el.getBoundingClientRect().width === el.previousElementSibling.getBoundingClientRect().width])(document.querySelector('.ansc'))`),
    ['codebox', true, 1, true],
    'after its block, the older one that says the same left alone',
  );

  await ctx.evaluate(`${button(1)}.click()`);
  await ran(2);
  await ctx.evaluate(`window.finish()`);
  await words('zebra 2');

  assert.deepEqual(await ctx.evaluate(`window.runs`), [
    { where: 'words', had: '', chat: one.id, handle: true, stopped: true },
    { where: 'words', had: 'zebra 1', chat: one.id, handle: true },
  ]);

  // the messages drawn again, and back from another chat
  await ctx.openChat(two.id);
  assert.equal(await ctx.evaluate(`document.querySelectorAll('.ansc').length`), 0);
  await ctx.openChat(one.id);
  await words('zebra 2');
  assert.equal(await ctx.evaluate(`document.querySelector('.ansc').previousElementSibling.className`), 'codebox');

  // its words are none of Claude's: not ⌘F's, and not those over the next block
  await ctx.cmd('KeyF');
  await ctx.waitFor(`document.activeElement?.closest('.fbox')`, { what: '⌘F' });
  await ctx.fill('.fbox input', 'stuck');
  await ctx.waitFor(`CSS.highlights.get('findnow')?.size`, { what: 'its own words found' });
  await ctx.fill('.fbox input', 'zebra');
  await ctx.waitFor(`!CSS.highlights.get('findnow')?.size`, { what: 'none of the card’s' });

  for (const type of ['keyDown', 'keyUp']) {
    await ctx.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }

  // a question first, on a folded one
  await ctx.evaluate(`${button(2)}.click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'where, asked' });

  assert.match(
    await ctx.evaluate(`document.querySelector('#ctxm').innerText`),
    /Run on orders…[\s\S]*dev[\s\S]*staging\s*this chat speaks of it/i,
  );

  await ctx.shot('2-first');
  assert.equal(await ctx.evaluate(`window.runs.length`), 2, 'nothing ran yet');
  await ctx.evaluate(`document.querySelectorAll('#ctxm button')[1].click()`);
  await ran(3);
  assert.equal(await ctx.evaluate(`window.runs[2].pick`), 'staging');
  assert.equal(await ctx.evaluate(`window.before`), 'The stuck ones:\n\nThen all of it:');
  await ctx.evaluate(`window.fails = true; window.finish()`);

  await ctx.waitFor(`document.querySelector('#log .codefold + .ansc')?.innerText.includes('the database said no')`, {
    what: 'what went wrong, under the fold',
  });

  await ctx.settle();
  await ctx.shot('3-wrong');

  // ▾, Put it away, Stop
  await ctx.evaluate(`document.querySelectorAll('#log .offmore')[1].click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'what else' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.innerText.includes('Open it, not run')).click()`,
  );

  assert.deepEqual(await ctx.evaluate(`window.opened`), [QUERY]);
  await ctx.evaluate(`window.at.menu([{ t: 'Copy', fn() {} }], document.querySelector('#log .codefold + .ansc'))`);

  assert.deepEqual(await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(row => row.innerText)`), [
    'Copy',
    'Run again',
    'Put it away',
  ]);

  await ctx.evaluate(`document.querySelectorAll('#ctxm button')[2].click()`);
  assert.equal(await ctx.evaluate(`document.querySelectorAll('.ansc').length`), 1);
  await ctx.evaluate(`${button(1)}.click()`);
  await ran(4);
  await ctx.waitFor(`${button(1)}.innerText.trim() === 'Stop'`, { what: 'Stop' });
  await ctx.evaluate(`${button(1)}.click()`);
  await ctx.waitFor(`!document.querySelector('.ansc')`, { what: 'no card' });
  assert.equal(await ctx.evaluate(`window.runs[3].stopped`), true);
  await ctx.waitFor(`${button(1)}.innerText.trim() === 'Run on orders · dev'`, { what: 'the button as it was' });

  // a selection
  await ctx.evaluate(`getSelection().selectAllChildren(document.querySelectorAll('#log .codebox code')[1])`);

  await ctx.evaluate(
    `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, metaKey: true, altKey: true, bubbles: true, cancelable: true }))`,
  );

  await ran(5);
  assert.deepEqual(await ctx.evaluate(`[window.runs[4].where, !!document.querySelector('.ansc')]`), ['beside', false]);

  // in another chat by the time it opens its tab: you stay there, and the tab comes once you are back
  await ctx.openChat(two.id);
  await ctx.evaluate(`window.finish()`);
  await ctx.sleep(800);
  const tab = `[...document.querySelectorAll('.ptab')].some(tab => tab.innerText.includes('Query'))`;

  assert.deepEqual(await ctx.evaluate(`[window.peix.state().current, ${tab}]`), [two.id, false]);
  await ctx.openChat(one.id);
  await ctx.waitFor(tab, { what: 'its tab, back in the chat' });
  await ctx.settle();
  await ctx.shot('4-back');
}
