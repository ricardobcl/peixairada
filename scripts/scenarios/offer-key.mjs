// ⌥⌘⏎ (chat/pick-block.js): what is selected, else the newest query or command, taken where it runs. What this checks: a
// part of a block selected in the transcript is taken as Claude wrote it, a query in a line of words too, and words that
// are neither say so and take nothing; with nothing selected, several blocks are a short list, its digits picking, and a
// single one is taken; a reply with none says so. In Claude's terminal: a draft stays, never sent; a drag there, painted
// by Claude, is taken whole from the transcript though the terminal broke its lines, for as long as it is painted, and
// the reply's own block again after. In a file's tab that has the keys: a part of a line, a selection over two of the
// stretches it is drawn in, whole lines picked by their numbers and ⌘A are each the file's own text, no number in it and no
// line's end lost; its notes are neither, and the reply's block is never taken for them; a drawn document's code is what
// its fence says, and a covered file gives nothing.
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join } from 'node:path';
import { chatLines, makeFixture, replyLines } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = realpathSync(tmpDir('peix-offer-key-'));
const cwd = join(dir, 'orders');
const screen = join(dir, 'screen.json');

const QUERY = `select id, state, reference, payload->>'reason' as reason, created_at, settled_at from ledger.entries where state = 'pending' and created_at < now() - interval '2 hours'
 order by created_at limit 100;`;

const reply = `On production, the stuck entries are:

\`\`\`sql
${QUERY}
\`\`\`

A quick one is \`select count(*) from ledger.entries\`, then restart it:

\`\`\`bash
npm run migrate -- --dry-run
\`\`\``;

mkdirSync(cwd);

// more than a stretch of 200 lines, its last block of notes over the second
const sheet = Array.from({ length: 260 }, (_, index) =>
  index === 210
    ? "-- The stuck entries, the oldest first: don't settle them by hand"
    : `select id from ledger.entries where state = 'pending' and batch = ${index + 1};`,
);

writeFileSync(join(cwd, 'stuck.sql'), `${sheet.join('\n')}\n`);
writeFileSync(join(cwd, 'notes.md'), '# Notes\n\nCount them:\n\n```sql\nselect count(*) from ledger.entries;\n```\n');
writeFileSync(join(cwd, '.env'), 'STORE_TOKEN=covered-words\n');

writeFileSync(
  screen,
  JSON.stringify({
    screen: [
      '⏺ On production, the stuck entries are:',
      '',
      "  select id, state, reference, payload->>'reason' as reason, created_at, settled_at",
      "  from ledger.entries where state = 'pending' and created_at < now() - interval '2 ho",
      "  urs'",
      '   order by created_at limit 100;',
      '',
      '  A quick one is select count(*) from ledger.entries, then restart it:',
      '',
      '  npm run migrate -- --dry-run',
      '',
    ],
  }),
);

const LOGIN = basename(userInfo().shell || 'zsh'); // the shell a tab is, as the server reads it (LOGIN_SHELL)

export const meta = { server: true, fake: true, fixture: 'auto', env: { FAKE_SCREEN: screen, FAKE_TUI: 'fullscreen' } };

export default async function (ctx) {
  const out = {};
  const at = seconds => new Date(Date.now() - seconds * 1000);

  const { chats } = makeFixture(ctx.fixture.dir, [{ cwd, title: 'Stuck entries', prompt: 'why?', reply, at: at(300) }]);
  const [{ id, file }] = chats;
  const add = lines => appendFileSync(file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);

  await ctx.evaluate(`(() => {
    window.pressed = [];
    window.peix.ext.register('acme', {
      blocks: block => block.kind === 'other' ? null
        : { label: block.kind === 'sql' ? 'Run orders · production' : 'Run it there', tone: block.kind === 'sql' ? 'production' : null,
            fn: given => window.pressed.push(given) },
    });
  })()`);

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelectorAll('#log pre').length === 2`, { what: 'its blocks' });

  const press = () =>
    ctx.evaluate(`(() => {
      const on = document.activeElement || document.body;
      return on.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, metaKey: true, altKey: true, bubbles: true, cancelable: true }));
    })()`);

  const taken = async count => {
    await ctx.waitFor(`window.pressed.length === ${count}`, { what: `press ${count}` });
    return ctx.evaluate(`window.pressed.at(-1)`);
  };

  const says = words =>
    ctx.waitFor(`document.querySelector('.note')?.textContent === ${JSON.stringify(words)}`, { what: words });

  // a part of what \`selector\` holds, selected
  const select = (selector, from, to) =>
    ctx.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let at = 0;
      for (let node; (node = walker.nextNode()); at += node.data.length) {
        if (${from} >= at && ${from} < at + node.data.length) range.setStart(node, ${from} - at);
        if (${to} > at && ${to} <= at + node.data.length) range.setEnd(node, ${to} - at);
      }
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return String(getSelection());
    })()`);

  // in the transcript
  const cut = QUERY.indexOf(' order by');

  await select('#log pre code', 0, cut);
  await press();
  out.part = await taken(1);
  ctx.assert.equal(out.part.text, QUERY.slice(0, cut).trimEnd());
  ctx.assert.deepEqual([out.part.from, out.part.kind, out.part.lang], ['selection', 'sql', 'sql']);
  ctx.assert.match(out.part.before, /On production, the stuck entries are:/);

  await select('#log .msg.assistant p code', 0, 'select count(*) from ledger.entries'.length);
  await press();
  ctx.assert.equal((await taken(2)).text, 'select count(*) from ledger.entries');

  await select('#log .msg.assistant p', 3, 23);
  await press();
  await says('What you selected is no query or command');
  await ctx.evaluate(`document.querySelector('.note').remove()`);

  // nothing selected: a short list
  await ctx.evaluate(`getSelection().removeAllRanges()`);
  await press();
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the short list' });
  await ctx.settle();

  out.list = await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].map(row => row.innerText.split('\\n'))`,
  );

  ctx.assert.deepEqual(
    out.list.map(([label]) => label),
    ['1Run orders · production', `2Type in ${LOGIN}`],
  );

  await ctx.shot('list');

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }))`,
  );

  ctx.assert.equal((await taken(3)).text, QUERY);

  // in Claude's terminal
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  await ctx.waitFor(`(window.peix.screen() || []).some(row => row.includes('npm run migrate'))`, {
    what: 'the reply drawn',
  });

  await ctx.evaluate(
    `document.querySelector('#termBody textarea').dispatchEvent(new InputEvent('input', { data: 'half a thought', inputType: 'insertText', bubbles: true }))`,
  );

  await ctx.waitFor(`(window.peix.screen() || []).some(row => row.includes('half a thought'))`, { what: 'a draft' });
  await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
  ctx.assert.equal(await press(), false, 'the key is the board’s');
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the short list, over the terminal' });
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // Claude has the mouse, and paints what a drag selects
  const paint = on =>
    ctx.evaluate(`new Promise(done => {
      const xt = window.peix.xt();
      const buffer = xt.buffer.active;
      const rows = Array.from({ length: xt.rows }, (_, row) => buffer.getLine(buffer.viewportY + row).translateToString(true));
      const first = rows.findIndex(row => row.includes('select id, state'));
      const last = rows.findIndex(row => row.includes('order by created_at'));
      const painted = rows.slice(first, last + 1).map((row, index) =>
        '\\x1b[' + (first + index + 1) + ';3H' + (${on} ? '\\x1b[48;5;153m' : '') + row.slice(2) + '\\x1b[0m').join('');
      xt.write('\\x1b7\\x1b[?1002h\\x1b[?1006h' + painted + '\\x1b8', () => done([first, last]));
    })`);

  // its rows go under the header, now it has the mouse: the grid is where it stays after that. The board looks twice
  // before it does, which is nothing ctx.settle() waits for, and the repaint would take the drag's paint with it
  await paint(false);

  await ctx.waitFor(`document.querySelector('#term').classList.contains('under')`, {
    what: 'its rows under the header',
  });

  await ctx.settle();
  const [first, last] = await paint(false);

  const box = await ctx.evaluate(
    `(() => { const rect = document.querySelector('#termBody .xterm-screen').getBoundingClientRect(); return { left: rect.left, top: rect.top, cell: rect.height / window.peix.xt().rows }; })()`,
  );

  const mouse = (type, row) =>
    ctx.send('Input.dispatchMouseEvent', {
      type,
      x: box.left + 40,
      y: box.top + (row + 0.5) * box.cell,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    });

  await mouse('mousePressed', first);
  await mouse('mouseMoved', first + 1);
  await paint(true);
  await mouse('mouseMoved', last);
  await mouse('mouseReleased', last);
  await ctx.shot('drag');
  await press();
  out.drag = await taken(4);
  ctx.assert.equal(out.drag.text, QUERY, 'as Claude wrote it, no line of the terminal’s own');
  ctx.assert.equal(out.drag.from, 'selection');
  ctx.assert.match(out.drag.before, /On production/);

  // painted up to the first row in sight: it goes on above
  await ctx.evaluate(
    `new Promise(done => window.peix.xt().write('\\x1b7\\x1b[1;1H\\x1b[48;5;153mselect\\x1b[0m\\x1b8', done))`,
  );

  await press();
  await says('Part of what you selected is out of sight');
  await ctx.evaluate(`new Promise(done => window.peix.xt().write('\\x1b7\\x1b[1;1H\\x1b[2K\\x1b8', done))`);

  await paint(false);
  await press();
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'let go: the reply’s own again' });
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  ctx.assert.ok(
    (await ctx.screen()).some(row => row.includes('half a thought')),
    'the draft is there',
  );

  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#log .msg.user').length`), 1, 'and was never sent');

  // a reply with none, and one with one
  add([...chatLines({ id, cwd, prompt: 'and now?', reply: 'Nothing to run.', at: at(20) })]);
  await ctx.waitFor(`window.peix.offers().then(all => !all.length)`, { what: 'no block' });
  await press();
  await says('No query or command in the last reply');
  add(replyLines({ id, cwd, text: 'One more:\n\n```sh\n! npm test\n```', at: at(10) }));
  await ctx.waitFor(`window.peix.offers().then(all => all.length === 1)`, { what: 'one' });
  await press();

  const draftSaid = async what => {
    await ctx.waitFor(
      `/^Type in Claude: there’s a draft of yours/.test(document.querySelector('.note')?.textContent)`,
      { what },
    );

    await ctx.evaluate(`document.querySelector('.note').remove()`);
  };

  await draftSaid('taken at once, and never typed after a draft');

  // in a file's tab, which has the keys
  const view = `document.querySelector('.fview:not([hidden])')`;

  const openFile = async (name, drawn) => {
    await ctx.evaluate(`(document.querySelector('#ptabsB .pnew') || document.querySelector('#plusBtn')).click()`);

    await ctx.waitFor(`document.querySelector('#ctxm[open] button')`, { what: '＋’s list' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.trim().startsWith('Its files')).click()`,
    );

    const row = `${view}?.querySelector('.fvrow[data-go="${join(cwd, name)}"]')`;

    await ctx.waitFor(row, { what: `${name} in its folder` });
    await ctx.evaluate(`${row}.click()`);
    await ctx.waitFor(`${view}?.querySelector('${drawn}')`, { what: `${name} drawn` });
    await ctx.waitFor(`${view}.contains(document.activeElement)`, { what: 'the keys in it' });
  };

  // from a line's column to another's, both from 1 and 0
  const mark = (first, from, last, to) =>
    ctx.evaluate(`(() => {
      const texts = [...${view}.querySelectorAll('.flt')];
      const spot = (line, col) => {
        const walker = document.createTreeWalker(texts[Math.floor((line - 1) / 200)], NodeFilter.SHOW_TEXT);
        let left = (line - 1) % 200;
        for (let node, on = col; (node = walker.nextNode());) {
          let at = 0;
          for (; left && at < node.length; at++) if (node.data[at] === '\\n') left--;
          if (left) continue;
          if (at + on <= node.length) return [node, at + on];
          on -= node.length - at;
        }
      };
      getSelection().setBaseAndExtent(...spot(${first}, ${from}), ...spot(${last}, ${to}));
      return String(getSelection());
    })()`);

  await openFile('stuck.sql', '.flt .hljs-keyword');
  const part = [sheet[4].indexOf('state ='), sheet[4].indexOf(' and batch')];

  await mark(5, part[0], 5, part[1]);
  await press();
  out.inFile = await taken(5);

  ctx.assert.deepEqual(
    { ...out.inFile, id: null },
    { id: null, kind: 'sql', lang: 'sql', text: "state = 'pending'", at: null, before: '', from: 'selection' },
  );

  await mark(199, 7, 202, 9);
  await ctx.shot('file');
  await press();
  const over = [sheet[198].slice(7), sheet[199], sheet[200], sheet[201].slice(0, 9)].join('\n');

  ctx.assert.equal((await taken(6)).text, over, 'over two stretches: no number in it, no line’s end lost');

  await mark(211, 4, 211, 21);
  await press();
  await says('What you selected is no query or command');
  await ctx.evaluate(`document.querySelector('.note').remove()`);

  // whole lines by their numbers, and all of it
  await ctx.evaluate(`(() => {
    const numbers = ${view}.querySelector('.fln');
    const rect = numbers.getBoundingClientRect(), high = rect.height / 200;
    const at = (type, line) => numbers.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: rect.left + 5, clientY: rect.top + (line - 0.5) * high }));
    Element.prototype.setPointerCapture = () => {};
    at('pointerdown', 2); at('pointermove', 4); at('pointerup', 4);
  })()`);

  await press();
  ctx.assert.equal((await taken(7)).text, sheet.slice(1, 4).join('\n'));

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', metaKey: true, bubbles: true, cancelable: true }))`,
  );

  await press();
  ctx.assert.equal((await taken(8)).text, sheet.join('\n'));

  // a document's own query, as drawn, and its words
  await openFile('notes.md', '.fvdoc pre code');
  await select('.fview:not([hidden]) .fvdoc pre code', 0, 'select count(*) from ledger.entries;'.length);
  await press();
  out.inDoc = await taken(9);

  ctx.assert.deepEqual(
    [out.inDoc.kind, out.inDoc.lang, out.inDoc.text],
    ['sql', 'sql', 'select count(*) from ledger.entries;'],
  );

  await select('.fview:not([hidden]) .fvdoc p', 0, 5);
  await press();
  await says('What you selected is no query or command');
  await ctx.evaluate(`document.querySelector('.note').remove()`);

  // a covered file: nothing of it, and never the reply's own for it
  await openFile('.env', '.fvsay');
  await ctx.evaluate(`getSelection().selectAllChildren(${view}.querySelector('.fvsay'))`);
  await press();
  await says('What you selected is no query or command');
  ctx.assert.equal(await ctx.evaluate(`window.pressed.length`), 9);

  return out;
}
