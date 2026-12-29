// A press that answers under its block, in the transcript (2026-12-28; chat/answers.js). What this checks: the card stands
// after its block, a folded one's after its row, and stays when the messages are drawn again and when you come back to
// the chat; the button is Stop while it runs, Run again after, and a run again finds its box as it was left; a question
// first, where the offer has one, and the row picked handed on; ▾ has the way that runs nothing; what went wrong is said
// in the card; Stop and Put it away take it, and what it waited for is told; its key's list says and does what the button
// does; one that failed is put away from ▾ too, and by a key; run again asks who answered, whatever the block's first offer, and another plugin's answer has a card of its own;
// none of its words is Claude's: not a block's,
// not ⌘F's; a selection has no place for a card and goes beside, in a tab that waits for you where you left the chat
// meanwhile. Over the real Claude Code: answers-real.mjs.
import { userInfo } from 'node:os';
import { basename } from 'node:path';
import { chatLines, makeFixture } from '../fixture.mjs';

const QUERY = `select id, state
from ledger.entries
where state = 'pending';`;

const LONG = `select id,\n${Array.from({ length: 30 }, (_, nr) => `  field_${nr},`).join('\n')}\n  state\nfrom ledger.entries;`;
const PODS = 'kubectl get pods -n acme';
const LOGIN = basename(userInfo().shell || 'zsh'); // the shell a tab is, as the server reads it (LOGIN_SHELL)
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
          reply: `The stuck ones:\n\n${fence(QUERY)}\n\nThen all of it:\n\n${fence(LONG)}\n\nThat is all.\n\n\`\`\`bash\n${PODS}\n\`\`\``,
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
        ...(!block.before.startsWith('Before') && { fn: given => window.opened.push(given.text) }),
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

  const buttons = () =>
    ctx.waitFor(`document.querySelectorAll('#log .offgo').length === 4`, { what: 'a button a block' });

  await buttons();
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

  // a question first, on a folded one; a message drawn again has its buttons a frame later
  await buttons();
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
  await ctx.evaluate(`document.querySelectorAll('#log .offmore')[0].click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'what else' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.innerText.includes('Open it, not run')).click()`,
  );

  assert.deepEqual(await ctx.evaluate(`window.opened`), [QUERY]);
  await ctx.evaluate(`window.at.menu([{ t: 'Copy', fn() {} }], document.querySelector('#log .codefold + .ansc'))`);

  assert.deepEqual(await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(row => row.innerText)`), [
    'Copy',
    'Run again',
    'Put it away\n⌥⌘⇧⏎',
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

  // its key, by its short list: what each button says, and what it does
  const key = (more = '') =>
    ctx.evaluate(
      `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, metaKey: true, altKey: true, ${more} bubbles: true, cancelable: true }))`,
    );

  const listed = async () => {
    await key();
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the short list' });
    return ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button .ct')].map(row => row.textContent.replace(/^\\d/, ''))`,
    );
  };

  const pick = nth => ctx.evaluate(`document.querySelectorAll('#ctxm button')[${nth}].click()`);

  assert.deepEqual(await listed(), ['Run on orders · dev', 'Run on orders…', `Type in ${LOGIN}`]);
  await pick(0);
  await ran(5);
  assert.deepEqual(await listed(), ['Stop', 'Run on orders…', `Type in ${LOGIN}`]);
  await pick(0);
  await ctx.waitFor(`!document.querySelector('.ansc')`, { what: 'stopped by its key' });
  assert.deepEqual(await ctx.evaluate(`[window.runs.length, window.runs[4].stopped]`), [5, true], 'and not run again');

  // another plugin's, picked under ▾: run again is its own to answer, on a command too; the next one starts clean
  await ctx.evaluate(`(() => {
    window.told = [];
    window.peix.ext.register('beta', {
      blocks: () => ({ label: 'Read it', answer: async box => {
        window.told.push(box.textContent);
        box.innerHTML = '<div style="padding:.6em .9em">yak ' + window.told.length + '</div>';
      } }),
    });
  })()`);

  const under = async (nth, says) => {
    await ctx.waitFor(`document.querySelectorAll('#log .offmore').length === 4`, { what: 'more than one thing to do' });
    await ctx.evaluate(`document.querySelectorAll('#log .offmore')[${nth}].click()`);
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: '▾' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.innerText.includes(${JSON.stringify(says)})).click()`,
    );
  };

  await under(3, 'Read it');
  await words('yak 1');
  await ctx.waitFor(`${button(3)}.innerText.trim() === 'Run again'`, { what: 'run again, on a command' });
  await ctx.evaluate(`${button(3)}.click()`);
  await words('yak 2');

  assert.deepEqual(
    await ctx.evaluate(
      `[window.told, [...document.querySelectorAll('.ptab')].some(tab => tab.innerText.includes('${LOGIN}'))]`,
    ),
    [['', 'yak 1'], false],
    'asked of who answered, and nothing typed in a shell',
  );

  await under(1, 'Read it');
  await words('yak 3');
  await under(1, 'Run on orders · dev');
  await ran(6);

  assert.deepEqual(
    await ctx.evaluate(`[window.runs[5].had, document.querySelectorAll('#log .ansc').length]`),
    ['', 2],
    'nothing of the other’s in its card, and one a block',
  );

  await ctx.evaluate(`${button(1)}.click()`);
  await ctx.waitFor(`document.querySelectorAll('#log .ansc').length === 1`, { what: 'stopped' });

  // a selection
  await ctx.evaluate(`getSelection().selectAllChildren(document.querySelectorAll('#log .codebox code')[1])`);
  await key();
  await ran(7);

  assert.deepEqual(
    await ctx.evaluate(`[window.runs[6].where, document.querySelectorAll('.ansc').length]`),
    ['beside', 1],
    'no card for it',
  );

  // in another chat by the time it opens its tab: you stay there, and the tab comes once you are back
  await ctx.openChat(two.id);
  await ctx.evaluate(`window.finish()`);
  await ctx.sleep(800);
  const tab = `[...document.querySelectorAll('.ptab')].some(tab => tab.innerText.includes('Query'))`;

  assert.deepEqual(await ctx.evaluate(`[window.peix.state().current, ${tab}]`), [two.id, false]);
  await ctx.openChat(one.id);
  await ctx.waitFor(tab, { what: 'its tab, back in the chat' });
  await buttons();
  await ctx.settle();
  await ctx.shot('4-back');

  // one that fails at its first run, of an offer with no second way: ▾ comes with it, to put it away
  await ctx.evaluate(`window.peix.ext.register('beta', { blocks: () => null })`);
  const arrow = `${button(0)}.parentElement.querySelector('.offmore')`;

  const cards = count =>
    ctx.waitFor(`document.querySelectorAll('#log .ansc').length === ${count}`, { what: `${count}` });

  await ctx.waitFor(`!${arrow}`, { what: 'nothing else to do with it' });
  await ctx.evaluate(`${button(0)}.click()`);
  await ran(8);
  await ctx.evaluate(`window.finish()`);

  await ctx.waitFor(`${button(0)}.innerText.trim() === 'Run again' && ${arrow}`, {
    what: '▾, with a card that failed',
  });

  await ctx.evaluate(`${arrow}.click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: '▾' });

  assert.deepEqual(await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(row => row.innerText)`), [
    'Run on orders · dev',
    'Put it away\n⌥⌘⇧⏎',
  ]);

  await ctx.shot('5-away');
  await cards(2);
  await pick(1);
  await cards(1);

  // by its key the last pressed goes first, then the one before: here of a plugin that offers nothing any more
  await ctx.evaluate(`${button(1)}.click()`);
  await ran(9);
  await ctx.evaluate(`window.finish()`);
  await cards(2);
  await key('shiftKey: true,');
  await cards(1);
  assert.match(await ctx.evaluate(`document.querySelector('#log .ansc').innerText`), /yak 2/);
  await key('shiftKey: true,');
  await cards(0);
  await key('shiftKey: true,');
  await ctx.waitFor(`document.querySelector('.note')?.innerText.includes('No answer here')`, { what: 'none left' });
}
