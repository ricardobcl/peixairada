// An editor in a plugin's place (API 9, 2026-12-22, plugin/editor.js): fetched when one is first asked for and not
// before, under the page's policy; coloured in the board's inks in both themes; ⌘⏎ runs it, all of it and what is
// selected; what could come from the plugin and from the language, narrowed as you type; a range marked as wrong till it
// changes; ⌘F its own find; ⌥-click and ⌃G more cursors, while the board's keys stay the board's; Esc shuts what is open
// in it, then gives the keys back, and the next steps back in the place; gone with its place, one still on its way too.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-pledit-'));
const config = join(box, 'config.json');

mkdirSync(join(box, 'plugins', 'words'), { recursive: true });
writeFileSync(join(box, 'plugins', 'words', 'plugin.json'), JSON.stringify({ name: 'words', api: 9, page: 'page.js' }));

writeFileSync(
  join(box, 'plugins', 'words', 'page.js'),
  `(() => {
  const TEXT = "select id, status -- the ones that failed\\nfrom orders\\nwhere status = 'failed'\\n  and total > 10\\nlimit 50";
  const said = window.acmeSaid = { runs: [], changes: 0, asked: [], back: 0 };
  let inside = 1;
  window.acmeWords = window.peix.ext.register('words', { places: [{ id: 'home', title: 'Words', icon: '', area: 'main',
    back: () => (inside ? (inside--, said.back++, true) : false),
    open: async (el, handle) => {
      el.innerHTML = '<div style="padding:16px;overflow:hidden"><div class="abox"></div></div>';
      const from = performance.now();
      window.acmeEditor = null;
      window.acmeEditor = await handle.editor(el.querySelector('.abox'), { lang: 'sql', value: TEXT, label: 'Query',
        onRun: (text, picked) => said.runs.push([text, picked]), onChange: () => { said.changes++; },
        complete: async at => { said.asked.push([at.word, at.asked]);
          return /\\.\\w*$/.test(at.text.slice(0, at.pos))
            ? [{ label: 'id', kind: 'column', detail: 'uuid' }, { label: 'status', kind: 'column', detail: 'text' }]
            : [{ label: 'orders', kind: 'table', detail: '12 columns', info: 'One a sale', boost: 50 }, { label: 'order_items', kind: 'table' }]; } });
      window.acmeTook = performance.now() - from;
    } }] });
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

const VK = { Escape: 27, Enter: 13, Space: 32, Tab: 9, ArrowDown: 40, ArrowRight: 39, Home: 36, End: 35, Backspace: 8 };
const CTRL = 2;
const META = process.platform === 'darwin' ? 4 : CTRL; // the editor's own Mod: ⌘, and Ctrl on a Linux
const TEXT_END = META === CTRL ? 'End' : 'ArrowDown';
const LINE_START = META === CTRL ? ['Home'] : ['KeyA', CTRL];

export default async function (ctx) {
  const out = {};

  const press = async (code, modifiers = 0) => {
    const key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code === 'Space' ? ' ' : code;
    const windowsVirtualKeyCode = VK[code] || code.charCodeAt(3);

    await ctx.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key, modifiers, windowsVirtualKeyCode });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, modifiers, windowsVirtualKeyCode });
  };

  const type = async text => {
    for (const char of text) {
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key: char, text: char });
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: char });
    }
  };

  const value = () => ctx.evaluate(`window.acmeEditor.value()`);

  const fetched = () =>
    ctx.evaluate(`performance.getEntriesByType('resource').filter(one => /cm-/.test(one.name)).length`);

  const open = () => ctx.evaluate(`window.acmeWords.openPlace('home')`);

  await ctx.waitFor(`!!window.acmeWords`, { what: 'the plugin' });
  ctx.assert.equal(await fetched(), 0, 'nothing of it is fetched before it is asked for');
  await open();
  await ctx.waitFor(`!!window.acmeEditor`, { what: 'the editor' });
  out.took = Math.round(await ctx.evaluate(`window.acmeTook`));
  out.files = await fetched();
  ctx.assert.ok(out.files >= 14, `${out.files} modules`);

  // ---- its inks are the board's
  const ink = words =>
    ctx.evaluate(
      `(el => el && getComputedStyle(el).color)([...document.querySelectorAll('.xed .cm-line span')].find(one => one.textContent === ${JSON.stringify(words)}))`,
    );

  const token = name =>
    ctx.evaluate(
      `(() => { const el = document.body.appendChild(document.createElement('i')); el.style.color = 'var(${name})'; const ink = getComputedStyle(el).color; el.remove(); return ink; })()`,
    );

  for (const [words, name] of [
    ['select', '--hl-key'],
    ["'failed'", '--hl-str'],
    ['50', '--hl-num'],
    ['-- the ones that failed', '--hl-com'],
  ]) {
    ctx.assert.equal(await ink(words), await token(name), words);
  }

  await ctx.settle();
  await ctx.shot('editor');

  // ---- run
  await ctx.evaluate(`window.acmeEditor.focus()`);
  await press('KeyA', META);
  ctx.assert.equal((await ctx.evaluate(`window.acmeEditor.selection()`)).text, await value());
  await press('Enter', META);
  out.run = await ctx.evaluate(`window.acmeSaid.runs`);
  ctx.assert.deepEqual(out.run, [[await value(), await value()]], '⌘⏎: the text, and what is selected');

  // ---- set: no change of yours, and ⌘Z has the last back
  const first = await value();

  await ctx.evaluate(`window.acmeEditor.set('select * from ')`);
  ctx.assert.equal(await value(), 'select * from ');
  ctx.assert.equal(await ctx.evaluate(`window.acmeSaid.changes`), 0);
  await press('KeyZ', META);
  ctx.assert.equal(await value(), first);
  await ctx.evaluate(`window.acmeEditor.set('select * from ')`);

  // ---- what could come
  await press(TEXT_END, META);
  await type('ord');

  await ctx.waitFor(`/^orders/.test(document.querySelector('.cm-tooltip-autocomplete [aria-selected]')?.innerText)`, {
    what: 'the list',
  });

  out.offered = await ctx.evaluate(
    `[...document.querySelectorAll('.cm-tooltip-autocomplete li')].slice(0, 3).map(row => row.innerText.replace(/\\s+/g, ' ').trim())`,
  );

  ctx.assert.equal(out.offered[0], 'orders 12 columns');
  await ctx.settle();
  await ctx.shot('complete');
  ctx.assert.deepEqual((await ctx.evaluate(`window.acmeSaid.asked`)).at(-1).at(1), false);
  await ctx.sleep(150); // CodeMirror takes no key for a list younger than this
  await press('Enter');
  ctx.assert.equal(await value(), 'select * from orders');
  await type(' where orders.');

  await ctx.waitFor(
    `[...document.querySelectorAll('.cm-tooltip-autocomplete li')].some(row => row.innerText.includes('uuid'))`,
    { what: 'after a dot' },
  );

  await press('Escape');

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[!!document.querySelector('.cm-tooltip-autocomplete'), !!document.activeElement.closest('.xed'), window.acmeSaid.back]`,
    ),
    [false, true, 0],
    'Esc shuts the list alone',
  );

  await type("status = 'x"); // its closing quote comes by itself
  ctx.assert.equal(await value(), "select * from orders where orders.status = 'x'");
  await press('Escape');

  await ctx.evaluate(`window.acmeEditor.set('select 1 ')`);
  await press(TEXT_END, META);
  await type('from');
  await ctx.waitFor(`!!document.querySelector('.cm-tooltip-autocomplete [aria-selected]')`, { what: 'the list again' });
  await ctx.sleep(150);
  await press('Enter');
  ctx.assert.equal(await value(), 'select 1 from\n', 'a word typed whole: ⏎ is a new line');
  await ctx.evaluate(`window.acmeEditor.set("select * from orders where orders.status = 'x'")`);
  await press(TEXT_END, META);

  // ---- wrong, till it changes
  await ctx.evaluate(`window.acmeEditor.mark({ from: 14, to: 20, message: 'No table is called that' })`);

  out.wrong = await ctx.evaluate(
    `(el => [el.textContent, el.getAttribute('aria-description'), getComputedStyle(el).textDecorationStyle])(document.querySelector('.xedwrong'))`,
  );

  ctx.assert.deepEqual(out.wrong, ['orders', 'No table is called that', 'wavy']);

  const spot = await ctx.evaluate(
    `(rect => [rect.left + rect.width / 2, rect.top + rect.height / 2])(document.querySelector('.xedwrong').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot[0], y: spot[1] });

  await ctx.waitFor(`document.querySelector('.xedsaid')?.textContent === 'No table is called that'`, {
    what: 'its words',
  });

  await ctx.settle();
  await ctx.shot('wrong');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 500 });
  await ctx.evaluate(`window.acmeEditor.focus()`);
  await type('!');
  ctx.assert.ok(await ctx.evaluate(`!!document.querySelector('.xedwrong')`), 'a change elsewhere leaves it');

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: spot[0],
    y: spot[1],
    button: 'left',
    clickCount: 1,
  });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: spot[0],
    y: spot[1],
    button: 'left',
    clickCount: 1,
  });

  await type('z');
  ctx.assert.ok(!(await ctx.evaluate(`!!document.querySelector('.xedwrong')`)), 'one in it lets it go');
  await ctx.evaluate(`window.acmeEditor.mark({ from: 0, message: 'here' })`);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.xedwrong').textContent`),
    'select',
    'a place is its word',
  );

  await ctx.evaluate(`window.acmeEditor.mark(null)`);
  ctx.assert.ok(!(await ctx.evaluate(`!!document.querySelector('.xedwrong')`)));

  // ---- its find, and the board's keys
  await ctx.evaluate(`window.acmeEditor.set('one two one two one'); window.acmeEditor.focus()`);
  await press('KeyF', META);

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[!!document.querySelector('.xed .cm-search'), document.activeElement.name, !!document.querySelector('.fhost:not([hidden]) input')]`,
    ),
    [true, 'search', false],
    "its own find, not the board's",
  );

  await type('two');
  await press('KeyG', META);
  ctx.assert.deepEqual(await ctx.evaluate(`window.acmeEditor.selection()`), { from: 4, to: 7, text: 'two' });
  await press('KeyG', META);
  ctx.assert.equal((await ctx.evaluate(`window.acmeEditor.selection()`)).from, 12);
  await ctx.settle();
  await ctx.shot('find');
  await press('Escape');

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[!!document.querySelector('.xed .cm-search'), !!document.activeElement.closest('.cm-content')]`,
    ),
    [false, true],
  );

  // more cursors: ⌃G the next match; typing goes to each
  await ctx.evaluate(`window.acmeEditor.set('one two one two one'); window.acmeEditor.focus()`);
  await press(...LINE_START);
  await press('KeyG', CTRL);
  await press('KeyG', CTRL);
  await press('KeyG', CTRL);
  await type('1');
  ctx.assert.equal(await value(), '1 two 1 two 1');
  await press('KeyD', META);
  ctx.assert.equal(await value(), '1 two 1 two 1', "⌘D is the board's");
  await ctx.evaluate(`window.acmeEditor.focus()`);
  await press(...LINE_START);
  await press('KeyG', CTRL);
  await press('KeyG', CTRL);
  await press('KeyG', CTRL);

  // ---- Esc: the cursors to one, the keys back, a step back in the place, the place shut
  const where = () =>
    ctx.evaluate(`[!!document.activeElement.closest('.xed'), window.acmeSaid.back, !!document.querySelector('.xed')]`);

  const cursors = count =>
    ctx.waitFor(`document.querySelectorAll('.xed .cm-cursor').length === ${count}`, { what: `${count} cursors` });

  await cursors(3);
  await press('Escape');
  await cursors(1);
  ctx.assert.deepEqual(await where(), [true, 0, true]);
  await press('Escape');
  ctx.assert.deepEqual(await where(), [false, 0, true]);
  await press('Escape');
  ctx.assert.deepEqual(await where(), [false, 1, true]);
  await press('Escape');
  await ctx.waitFor(`!document.querySelector('.xed')`, { what: 'the place shut, its editor gone' });

  // one on its way as its place shuts leaves nothing behind
  await ctx.evaluate(`window.acmeWords.openPlace('home'); window.acmeWords.closePlace()`);
  await ctx.waitFor(`!!window.acmeEditor`, { what: 'the late one' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('.xed, .cm-editor').length`), 0);

  await ctx.evaluate(
    `window.acmeEditor.set('x'), window.acmeEditor.mark({ from: 0, message: '' }), window.acmeEditor.close()`,
  );

  ctx.assert.match(
    await ctx.evaluate(
      `window.acmeWords.editor(document.createElement('div'), { lang: 'perl' }).catch(error => error.message)`,
    ),
    /perl is none of sql, json, text/,
  );

  return out;
}
