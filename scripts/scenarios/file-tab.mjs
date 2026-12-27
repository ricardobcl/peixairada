// A file on a tab of the chat (js/file/, server/files.mjs): ＋'s Its files is a folder's list, a row goes on in the same
// tab and Back returns; the next file takes that tab, its name slanted, until a scroll in it keeps it. Code in colour at
// its line; an edit made on disk is followed with the line read held where it was and what changed marked; a look nothing
// answers leaves it be; ⌘F finds in it; the lines picked go to Claude as @path#L. A document drawn with the picture
// beside it, its Source, its links; a table, a tree, a picture; a log followed at its end; an .env covered until Show; a
// file on a branch alone says so; a name several files have is a list; a reload brings the tabs back.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

const cwd = join(realpathSync(tmpDir('peix-file-tab-')), 'storefront');

/** @param {string} file @param {string | Buffer} [text] */
const put = (file, text = `${file}\n`) => {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), text);
};

const git = (...args) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

const code = Array.from({ length: 60 }, (_, at) =>
  [
    `/** The total of order ${at + 1}, its lines added up. */`,
    `export function total${at + 1}(lines: Line[]): number {`,
    `  const sum = lines.reduce((all, line) => all + line.price * line.count, 0); // ${at + 1}`,
    '',
    "  return Number(sum.toFixed(2)) || Number('0');",
    '}',
    '',
  ].join('\n'),
).join('\n');

const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" rx="18" fill="#c96442"/><circle cx="70" cy="60" r="30" fill="#fff"/></svg>`;

export default async function (ctx) {
  const out = {};

  put('src/orders/totals.ts', code);
  put('src/orders/index.js', 'export * from "./totals.ts";\n');
  put('src/cart/index.js', 'export const cart = [];\n');

  put(
    'docs/README.md',
    '---\nowner: acme\n---\n\n# Storefront\n\nHow the **totals** are added up, with the code in [totals.ts](../src/orders/totals.ts#L30).\n\n![The mark](mark.svg)\n\n| Step | What |\n|---|---|\n| 1 | Read the lines |\n| 2 | Add them up |\n\n```ts\nconst sum = 1 + 1;\n```\n',
  );

  put('docs/mark.svg', drawing);
  put('data/orders.csv', 'order,customer,total\nA-1,"Doe, Jan",12.50\nA-2,"She said ""yes""",7.00\nA-3,Kim,130.25\n');
  const orders = Array.from({ length: 120 }, (_, at) => ({ id: `A-${at}`, state: at % 3 ? 'paid' : 'refused' }));

  put('data/report.json', JSON.stringify({ orders, open: true }, null, 2));

  put(
    'data/run.log',
    `${Array.from({ length: 300 }, (_, at) => `12:00:${at % 60} \x1b[32minfo\x1b[0m line ${at + 1}`).join('\n')}\n`,
  );

  put('data/blob.bin', Buffer.from([1, 0, 2, 0]));
  put('.env', 'STORE_TOKEN=covered-words\n');
  git('init', '-q', '-b', 'main');
  git('add', 'src', 'docs');
  git('commit', '-qm', 'one');
  git('checkout', '-qb', 'old-report');
  put('old/report.js', 'export const old = true;\n');
  git('add', 'old');
  git('commit', '-qm', 'two');
  git('checkout', '-q', 'main');

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Order totals', prompt: 'where is it?', reply: 'In `index.js`, and old/report.js.', at: new Date() },
  ]);

  const { id } = chats[0];

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${id}"]').click()`);
  await ctx.waitFor(`document.querySelectorAll('#log a[data-path][href]').length > 1`, { what: 'the paths found' });

  const view = `document.querySelector('.fview:not([hidden])')`;

  const said = () =>
    ctx.evaluate(`(() => {
      const view = ${view};
      return {
        title: view.querySelector('.fvhead b, .fvhead .tbt')?.textContent || view.querySelector('.fvhead').textContent,
        head: view.querySelector('.fvhead').textContent,
        tabs: [...document.querySelectorAll('.ptabs .ptab')].map(tab => tab.textContent.trim() + (tab.classList.contains('loose') ? ' (loose)' : '')),
        text: view.querySelector('.fvbody').textContent,
      };
    })()`);

  const has = (js, what) => ctx.waitFor(`(() => { const view = ${view}; return view && (${js}); })()`, { what });

  const press = label =>
    ctx.evaluate(
      `[...${view}.querySelectorAll('.fvhead button')].find(at => at.textContent.trim() === ${JSON.stringify(label)}).click()`,
    );

  const escape = async () => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
  };

  /** ＋ › Its files, then a row at a time. */
  const walk = async (...names) => {
    await ctx.evaluate(`(document.querySelector('#ptabsB .pnew') || document.querySelector('#plusBtn')).click()`);
    await ctx.waitFor(`document.querySelector('#ctxm[open] button')`, { what: '＋’s list' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.trim().startsWith('Its files')).click()`,
    );

    for (const [at, name] of names.entries()) {
      const path = join(cwd, ...names.slice(0, at + 1));

      await has(`view.querySelector('.fvrow[data-go="${path}"]')`, `${name} in its folder`);
      await ctx.evaluate(`${view}.querySelector('.fvrow[data-go="${path}"]').click()`);
    }
  };

  // ---- a folder, then a file, in one tab
  await walk();
  await has(`view.querySelector('.fvrow')`, 'the folder’s names');
  out.folder = await ctx.evaluate(`[...${view}.querySelectorAll('.fvrow span')].map(row => row.textContent)`);
  ctx.assert.deepEqual(out.folder, ['data', 'docs', 'src', '.env']);
  await ctx.shot('folder');
  await walk('src', 'orders', 'totals.ts');
  await has(`view.querySelector('.flt .hljs-keyword')`, 'the code in colour');
  out.code = await said();
  ctx.assert.deepEqual(out.code.tabs.slice(1), ['totals.ts (loose)']);
  ctx.assert.match(out.code.head, /419 lines/);
  await ctx.shot('code');

  // ---- an edit on disk is followed, the line read held; a scroll keeps the tab
  const box = await ctx.evaluate(
    `(r => ({ x: r.left + r.width / 2, y: r.top + 80, left: r.left + 20, top: r.top }))(${view}.querySelector('.fvbody').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0, deltaY: 3600 });
  await has(`view.querySelector('.fvbody').scrollTop > 3000`, 'the scroll');
  await ctx.waitFor(`document.querySelector('.ptab.on[data-tab^="file:"]:not(.loose)')`, { what: 'the tab kept' });

  const top = () =>
    ctx.evaluate(`(() => {
      const body = ${view}.querySelector('.fvbody'), at = body.getBoundingClientRect();
      const range = document.caretRangeFromPoint(at.left + 200, at.top + 4);
      const chunk = range.startContainer.parentElement.closest('.flt');
      const upto = document.createRange();
      upto.setStart(chunk, 0); upto.setEnd(range.startContainer, range.startOffset);
      const line = upto.toString().split('\\n').length - 1;
      return chunk.textContent.split('\\n')[line];
    })()`);

  // a line that names its order, at the top
  await ctx.evaluate(
    `(() => { const body = ${view}.querySelector('.fvbody'); body.scrollTop = 8 + 18 * (7 * 24 + 1) + 5; })()`,
  );

  await ctx.settle();
  const before = await top();

  ctx.assert.match(before, /total25/);
  const text = readFileSync(join(cwd, 'src/orders/totals.ts'), 'utf8').split('\n');

  text.splice(3, 0, '  // one more', '  // and one');
  text[7 * 26 + 4] = '  const sum = 0; // what Claude wrote';
  writeFileSync(join(cwd, 'src/orders/totals.ts'), text.join('\n'));
  await has(`view.querySelector('.flt') && view.textContent.includes('what Claude wrote')`, 'the edit');
  ctx.assert.equal(await top(), before, 'the line read stays where it was');
  await has(`view.querySelectorAll('.fch').length === 2`, 'the two changes marked');
  await has(`/3 changed/.test(view.querySelector('.fvhead').textContent)`, 'and counted');
  await ctx.settle();
  await ctx.shot('changed');

  // ---- nothing answers for two looks, as while the server starts again: the file stays, where it was read
  await ctx.evaluate(`(() => {
    const asked = window.fetch;
    window.__unanswered = 0;
    window.fetch = (url, ...rest) => {
      if (!String(url).includes('/file?')) return asked(url, ...rest);
      if (++window.__unanswered > 2) window.fetch = asked;
      return window.__unanswered > 2 ? asked(url, ...rest) : Promise.reject(new TypeError('Failed to fetch'));
    };
    ${view}.querySelector('.flt').__was = true;
  })()`);

  await ctx.waitFor(`window.__unanswered >= 2`, { what: 'two looks nothing answered' });
  await ctx.settle();
  ctx.assert.ok(await ctx.evaluate(`!!${view}.querySelector('.flt')?.__was`), 'the same lines, not drawn again');
  ctx.assert.equal(await top(), before, 'and the line read where it was');
  appendFileSync(join(cwd, 'src/orders/totals.ts'), '// the end\n');
  await has(`view.textContent.includes('// the end')`, 'followed again once it answers');
  ctx.assert.equal(await top(), before);
  writeFileSync(join(cwd, 'src/orders/totals.ts'), text.join('\n'));
  await has(`!view.textContent.includes('// the end')`, 'the file as it was');

  // ---- ⌘F in it
  await ctx.evaluate(`document.querySelector('.fview:not([hidden])').focus()`);

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', metaKey: true, bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelector('.fbox input')?.getClientRects().length`, { what: 'the find' });
  await ctx.send('Input.insertText', { text: 'what claude' });
  await ctx.waitFor(`/1/.test(document.querySelector('.fbox .fnum').textContent)`, { what: 'its one match' });
  await ctx.shot('find');
  await escape();

  // ---- lines picked by their numbers, given to Claude
  const line = await ctx.evaluate(
    `(r => ({ x: r.left + 24, y: r.top + 100 }))(${view}.querySelector('.fvbody').getBoundingClientRect())`,
  );

  for (const [type, down] of [
    ['mousePressed', line.y],
    ['mouseMoved', line.y + 36],
    ['mouseReleased', line.y + 36],
  ]) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: line.x, y: down, button: 'left', buttons: 1, clickCount: 1 });
  }

  await has(`/lines \\d+–\\d+/.test(view.querySelector('.fvhead').textContent)`, 'three lines picked');
  await ctx.shot('picked');
  await press('Give to Claude');
  await ctx.waitFor(`document.querySelector('#give').open`, { what: 'the sheet' });
  out.given = await ctx.evaluate(`document.querySelector('#giveText').value`);
  ctx.assert.match(out.given, /^@src\/orders\/totals\.ts#L\d+-\d+ $/);
  await escape();
  await ctx.waitFor(`!document.querySelector('#give').open`, { what: 'the sheet dropped' });

  // ---- a document: its picture, its Source, its link in the same tab, and Back
  await walk('docs', 'README.md');
  await has(`[...view.querySelectorAll('.fvdoc img')].some(img => img.naturalWidth)`, 'the picture beside it');
  await ctx.settle();
  out.doc = await said();
  ctx.assert.deepEqual(out.doc.tabs.slice(1), ['totals.ts', 'README.md (loose)']);
  await ctx.shot('doc');
  await press('Source');
  await has(`view.querySelector('.flt')?.textContent.includes('![The mark](mark.svg)')`, 'its text');
  await press('Source');
  await has(`view.querySelector('.fvdoc a[data-raw]')`, 'the document again');
  await ctx.evaluate(`${view}.querySelector('.fvdoc a[data-raw]').click()`);
  await has(`view.querySelector('.fask')`, 'the code at the line of the link');

  // ---- a table, a tree, a picture
  await walk('data', 'orders.csv');
  await has(`view.querySelector('.fvtable')`, 'the table');

  out.table = await ctx.evaluate(
    `[...${view}.querySelectorAll('.fvtable tr')].map(row => [...row.children].slice(1).map(cell => cell.textContent))`,
  );

  ctx.assert.deepEqual(out.table.slice(0, 3), [
    ['order', 'customer', 'total'],
    ['A-1', 'Doe, Jan', '12.50'],
    ['A-2', 'She said "yes"', '7.00'],
  ]);

  await ctx.shot('table');
  await walk('data', 'report.json');
  await has(`view.querySelector('.fvtree')?.textContent.includes('orders')`, 'the tree');
  await ctx.shot('tree');

  // its find: the pieces that have the words, ⏎ from one to the next, past those drawn at first and round
  const piece = `(() => {
    const now = [...${view}.querySelectorAll('.jsnh.now')], edge = ${view}.querySelector('.fvbody').getBoundingClientRect();
    const at = now[0]?.querySelector('mark').getBoundingClientRect();
    return JSON.stringify([document.querySelector('.fbox .fnum').textContent, now.length, /A-\\d+/.exec(now[0]?.textContent)?.[0], !!at && at.top > edge.top && at.bottom < edge.bottom]);
  })()`;

  const step = async (count, shift = 0) => {
    for (let at = 0; at < count; at++) {
      for (const type of ['keyDown', 'keyUp']) {
        await ctx.send('Input.dispatchKeyEvent', {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          modifiers: shift,
          ...(type === 'keyDown' ? { text: '\r' } : {}),
        });
      }
    }

    return JSON.parse(await ctx.evaluate(piece));
  };

  await ctx.cmd('KeyF');
  await ctx.waitFor(`document.querySelector('.fbox input')?.getClientRects().length`, { what: 'its find' });
  await ctx.send('Input.insertText', { text: 'refused' });
  await ctx.waitFor(`/of 40/.test(document.querySelector('.fbox .fnum').textContent)`, { what: 'the pieces' });
  ctx.assert.deepEqual(await step(0), ['1 of 40', 1, 'A-0', true]);
  ctx.assert.deepEqual(await step(1), ['2 of 40', 1, 'A-3', true]);
  await ctx.shot('tree-find');
  ctx.assert.deepEqual(await step(30), ['32 of 40', 1, 'A-93', true]);
  ctx.assert.deepEqual(await step(33, 8), ['39 of 40', 1, 'A-114', true]);
  await escape();
  await has(`!document.querySelector('.fbox') && !view.querySelector('.jsnh')`, 'the tree again');
  await walk('docs', 'mark.svg');
  await has(`view.querySelector('.fvpic img')?.naturalWidth === 240`, 'the picture');
  await ctx.shot('picture');

  // ---- a log, followed at its end
  await walk('data', 'run.log');
  await has(`view.textContent.includes('info line 300')`, 'the log, its colours’ codes taken out');

  await has(
    `(at => at.scrollTop + at.clientHeight >= at.scrollHeight - 2)(view.querySelector('.fvbody'))`,
    'at its end',
  );

  appendFileSync(join(cwd, 'data/run.log'), '12:30:00 info one more\n');
  await has(`view.textContent.includes('one more')`, 'what was added');

  await has(
    `(at => at.scrollTop + at.clientHeight >= at.scrollHeight - 2)(view.querySelector('.fvbody'))`,
    'still at its end',
  );

  await ctx.settle();
  await ctx.shot('log');

  // run again into the same file, and longer: the new run alone
  writeFileSync(
    join(cwd, 'data/run.log'),
    `${readFileSync(join(cwd, 'data/run.log'), 'utf8').replaceAll('info', 'pass')}12:30:01 pass at the end\n`,
  );

  await has(`view.textContent.includes('pass at the end')`, 'the new run’s end');
  ctx.assert.ok(!(await said()).text.includes('info'), 'nothing of the old run over it');

  // ---- covered, no text, on a branch alone, several of a name
  await walk('.env');
  await has(`/environment file/.test(view.querySelector('.fvsay')?.textContent)`, 'the cover');
  ctx.assert.ok(!(await said()).text.includes('covered-words'));
  await ctx.shot('covered');
  await ctx.evaluate(`[...${view}.querySelectorAll('.fvsay button')].find(at => at.textContent === 'Show').click()`);
  await has(`view.querySelector('.flt')?.textContent.includes('covered-words')`, 'its text, asked for');
  await press('Cover it');
  await has(`view.querySelector('.fvsay') && !view.textContent.includes('covered-words')`, 'covered again');
  await walk('data', 'blob.bin');
  await has(`/not text/.test(view.querySelector('.fvsay')?.textContent)`, 'no text');

  await ctx.evaluate(`document.querySelector('.ptabs .ptab[data-tab="chat"]').click()`);
  await ctx.waitFor(`document.querySelector('#log').getClientRects().length`, { what: 'the chat again' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#log a[data-path]')].find(at => at.dataset.path === 'old/report.js').click()`,
  );

  await has(`view.querySelector('.flt')?.textContent.includes('old = true')`, 'the file of the branch');
  out.branch = (await said()).head;
  ctx.assert.match(out.branch, /on the branch old-report alone/);
  await ctx.shot('branch');
  await ctx.evaluate(`document.querySelector('.ptabs .ptab[data-tab="chat"]').click()`);

  await ctx.evaluate(
    `[...document.querySelectorAll('#log a[data-path]')].find(at => at.dataset.path === 'index.js').click()`,
  );

  await ctx.waitFor(`document.querySelectorAll('#ctxm[open] button').length > 1`, { what: 'the two of the name' });
  await ctx.evaluate(`document.querySelectorAll('#ctxm button')[0].click()`);
  await has(`view.querySelector('.flt')?.textContent.includes('export')`, 'the one picked');
  out.tabs = (await said()).tabs;
  ctx.assert.deepEqual(out.tabs.slice(1), ['totals.ts', 'index.js (loose)']);

  // ---- a reload brings them back
  await ctx.reload();
  await has(`view.querySelector('.flt')?.textContent.includes('export')`, 'the file after a reload');
  ctx.assert.deepEqual((await said()).tabs.slice(1), ['totals.ts', 'index.js (loose)']);

  // ---- narrow, and dark
  await ctx.evaluate(
    `document.querySelector('.ptabs .ptab[data-tab="file:${join(cwd, 'src/orders/totals.ts')}"]').click()`,
  );

  await has(`view.querySelector('.flt .hljs-keyword')`, 'the code again');
  await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);
  await ctx.settle();
  await ctx.shot('dark');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 900,
    height: 760,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.settle();
  await ctx.shot('narrow');
  await walk('docs', 'README.md');
  await has(`[...view.querySelectorAll('.fvdoc img')].some(img => img.naturalWidth)`, 'the document, narrow');
  await ctx.settle();
  await ctx.shot('narrow-doc');

  // ---- closed, it is gone
  await ctx.evaluate(`document.querySelector('.ptab.on[data-tab^="file:"] .x').click()`);
  await ctx.waitFor(`document.querySelectorAll('.fview').length <= 1`, { what: 'its box taken off' });
  return { ...out, code: out.code.head, doc: out.doc.head };
}
