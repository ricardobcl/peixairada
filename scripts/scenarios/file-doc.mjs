// A document drawn beside the chat (js/file/views.js) while Claude writes in it: what you read stays where it was with
// lines put in above it, with what is around it changed and with the block itself rewritten; the words you selected
// stay selected and a block of code you unfolded stays open; a picture made again beside it is shown as it is now.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

const cwd = join(realpathSync(tmpDir('peix-file-doc-')), 'storefront');

const mark = wide =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="40"><path d="M0 0h40v40H0z"/></svg>`;

const code = Array.from({ length: 9 }, (_, at) => `const line${at} = ${at};`).join('\n');

const part = at =>
  `## Part ${at}\n\nParagraph ${at} of the plan, some words to read.\n\n${at === 41 ? `\`\`\`js\n${code}\n\`\`\`\n\n` : ''}`;

const first = `<img src="mark.svg" alt="Its mark">\n\n# Plan\n\n![The mark](mark.svg)\n\n${Array.from({ length: 80 }, (_, at) => part(at)).join('')}`;

export default async function (ctx) {
  const out = {};
  const put = (name, text) => writeFileSync(join(cwd, name), text);

  mkdirSync(cwd, { recursive: true });
  put('PLAN.md', first);
  put('mark.svg', mark(120));

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'The plan', prompt: 'where is it?', reply: 'In PLAN.md.', at: new Date() },
  ]);

  const { id } = chats[0];

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${id}"]').click()`);
  await ctx.waitFor(`document.querySelector('#log a[data-path][href]')`, { what: 'the document’s name, a link' });
  await ctx.evaluate(`document.querySelector('#log a[data-path][href]').click()`);

  const view = `document.querySelector('.fview:not([hidden])')`;
  const has = (js, what) => ctx.waitFor(`(() => { const view = ${view}; return view && (${js}); })()`, { what });

  const pictures = `[...view.querySelectorAll('.fvdoc img')].map(img => img.naturalWidth).join(' ')`;

  await has(`view.querySelectorAll('.fvdoc h2').length === 80`, 'the document drawn');
  await has(`${pictures} === '120 120'`, 'its pictures');

  /** What stands where you read: the heading's words and how far under the top it is. */
  const heading = words =>
    ctx.evaluate(`(() => {
      const body = ${view}.querySelector('.fvbody');
      const at = [...body.querySelectorAll('h2')].find(head => head.textContent.startsWith(${JSON.stringify(words)}));
      return Math.round(at.getBoundingClientRect().top - body.getBoundingClientRect().top);
    })()`);

  const near = (now, was, what) => ctx.assert.ok(Math.abs(now - was) <= 1, `${what}: ${was} px down, now ${now}`);
  const selected = () => ctx.evaluate(`getSelection().toString()`);

  await ctx.evaluate(`(() => {
    const body = ${view}.querySelector('.fvbody');
    const find = (tag, words) => [...body.querySelectorAll(tag)].find(at => at.textContent.startsWith(words));
    body.scrollTop += find('h2', 'Part 40').getBoundingClientRect().top - body.getBoundingClientRect().top - 3;
    body.querySelector('details.codefold').open = true;
    getSelection().selectAllChildren(find('p', 'Paragraph 42 '));
  })()`);

  await ctx.settle();
  const stood = await heading('Part 40');
  const words = await selected();

  ctx.assert.equal(stood, 3);
  ctx.assert.match(words, /^Paragraph 42 of the plan/);

  // ---- lines put in above, a part under it said otherwise, the picture made again
  const above = Array.from({ length: 12 }, (_, at) => `Claude put this line in, ${at + 1}.\n\n`).join('');
  const second = `Read this first.\n\n${first.replace('# Plan\n\n', `# Plan\n\n${above}`).replace('Paragraph 45 of', 'Paragraph 45, new, of')}`;

  put('mark.svg', mark(200));
  put('PLAN.md', second);
  await has(`view.textContent.includes('put this line in, 12')`, 'the lines above');
  await has(`${pictures} === '200 200'`, 'the pictures as they are now');
  await ctx.settle();
  await ctx.shot('held');
  near(await heading('Part 40'), stood, 'the part read, with lines put in above it');
  ctx.assert.equal(await selected(), words, 'the words selected');
  ctx.assert.ok(await ctx.evaluate(`${view}.querySelector('details.codefold').open`), 'the code left unfolded');

  out.order = await ctx.evaluate(
    `[...${view}.querySelectorAll('.fvdoc > :is(h1, h2, p, details)')].map(at => at.textContent.trim().split('\\n')[0])`,
  );

  ctx.assert.equal(out.order.length, 2 + 12 + 1 + 160 + 1, 'every block once');
  ctx.assert.deepEqual(out.order.slice(0, 3), ['Read this first.', 'Plan', 'Claude put this line in, 1.']);

  ctx.assert.equal(
    out.order.indexOf('Paragraph 45, new, of the plan, some words to read.'),
    out.order.indexOf('Part 45') + 1,
  );

  // ---- the part itself rewritten, and one above it taken out
  put(
    'PLAN.md',
    second
      .replace('## Part 40\n', '## Part 40, said again\n')
      .replace(part(12), '')
      .replace(/<img.*\n\n/, ''),
  );

  await has(`view.textContent.includes('Part 40, said again')`, 'the part rewritten');
  await ctx.settle();
  await has(`${pictures} === '200'`, 'one picture gone');
  near(await heading('Part 40, said again'), stood, 'the part read, rewritten');
  ctx.assert.equal(await selected(), words, 'the words selected still');

  // ---- the words given to Claude, under the document's name; with none selected, its name alone
  const give = `[...${view}.querySelectorAll('button')].find(at => at.textContent.trim() === 'Give to Claude')`;

  const sheet = async () => {
    const at = await ctx.evaluate(`(rect => ({ x: rect.left + 9, y: rect.top + 9 }))(${give}.getBoundingClientRect())`);

    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    }

    await ctx.waitFor(`document.querySelector('#give').open`, { what: 'the sheet' });
    return ctx.evaluate(`document.querySelector('#giveText').value`);
  };

  out.tip = await ctx.evaluate(`(give => give.dataset.tip ?? give.title)(${give})`);
  ctx.assert.match(out.tip, /^The words you selected/);
  await ctx.evaluate(`getSelection().removeAllRanges()`); // as a press on a button may do
  ctx.assert.equal(await sheet(), `@PLAN.md\n> ${words.trim()}\n`);
  await ctx.settle();
  await ctx.shot('given');
  await ctx.evaluate(`document.querySelector('#give').close()`);

  await ctx.waitFor(`/^Its name/.test((give => give.dataset.tip ?? give.title)(${give}))`, {
    what: 'the words let go, once given',
  });

  ctx.assert.equal(await sheet(), '@PLAN.md ');
  await ctx.evaluate(`document.querySelector('#give').close()`);

  // over two blocks, each its own lines of the quote
  await ctx.evaluate(`(() => {
    const [head, words] = ['h2', 'p'].map(tag => [...${view}.querySelectorAll(tag)].find(at => /^(?:Part|Paragraph) 43/.test(at.textContent)));
    getSelection().setBaseAndExtent(head.firstChild, 0, words.firstChild, 12);
  })()`);

  await ctx.waitFor(`/^The words/.test((give => give.dataset.tip ?? give.title)(${give}))`, {
    what: 'others selected',
  });

  // Firefox copies two blocks with an empty line between them
  ctx.assert.equal((await sheet()).replace('>\n', ''), '@PLAN.md\n> Part 43\n> Paragraph 43\n');
  await ctx.evaluate(`document.querySelector('#give').close()`);

  // ---- in the dark
  await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);
  await ctx.settle();
  await ctx.shot('dark');
  out.order = out.order.length;
  return out;
}
