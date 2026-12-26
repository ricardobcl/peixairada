// What a file's tab marks as changed since your last word (js/file/tabs.js, server/before.mjs): the edits made before it
// was opened, as when you press the path in the reply; those made while another chat was in front; those that came with
// your word in one look. And the lines you picked in it, by their numbers or their words, go on being those lines while
// Claude edits elsewhere in the file, till it edits them.
import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { makeFixture, slugOf, toolLines } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto' };

const cwd = join(realpathSync(tmpDir('peix-file-changed-')), 'shop');
const path = join(cwd, 'src/cart.js');
const lines = Array.from({ length: 200 }, (_, at) => `add(${at + 1});`);
const save = () => writeFileSync(path, `${lines.join('\n')}\n`);

mkdirSync(join(cwd, 'src'), { recursive: true });
lines[9] = 'Claude(10);';
save();

export default async function (ctx) {
  const now = Date.now();

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'The cart',
      prompt: 'change the tenth line',
      reply: 'Done, in src/cart.js.',
      at: new Date(now - 60_000),
      lines: id =>
        toolLines({
          id,
          cwd,
          name: 'Edit',
          input: { file_path: path },
          result: 'The file has been updated.',
          toolUseResult: {
            filePath: path,
            originalFile: null,
            structuredPatch: [
              { oldStart: 9, newStart: 9, lines: [' add(9);', '-add(10);', '+Claude(10);', ' add(11);'] },
            ],
          },
          at: new Date(now - 90_000),
        }),
    },
    { cwd, title: 'Another', prompt: 'hello', reply: 'Hello.', at: new Date(now - 600_000) },
  ]);

  const [{ id }, other] = chats;
  const view = `document.querySelector('.fview:not([hidden])')`;
  const has = (js, what) => ctx.waitFor(`(() => { const view = ${view}; return view && (${js}); })()`, { what });
  const marked = () => ctx.evaluate(`[...${view}.querySelectorAll('.fch')].length`);

  /** A word of yours in the transcript, and the page told of it. */
  const word = async text => {
    const file = join(ctx.fixture.dir, 'projects', slugOf(cwd), `${id}.jsonl`);
    const was = await ctx.evaluate(`window.peix.session('${id}').lastUserAt`);

    const first = readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
      .find(line => line.type === 'user');

    appendFileSync(
      file,
      `${JSON.stringify({ ...first, uuid: randomUUID(), timestamp: new Date().toISOString(), message: { role: 'user', content: text } })}\n`,
    );

    return ctx.waitFor(`window.peix.session('${id}').lastUserAt !== '${was}'`, { what: `“${text}” heard` });
  };

  await ctx.waitFor(`window.peix.session('${id}') && window.peix.session('${other.id}')`, { what: 'the chats' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelector('#log a[data-path][href]')`, { what: 'the path in its reply' });

  // ---- opened from the reply, the edit already made
  await ctx.evaluate(`document.querySelector('#log a[data-path][href]').click()`);
  await has(`/1 changed/.test(view.querySelector('.fvhead').textContent)`, 'the edit before it was opened');
  ctx.assert.equal(await marked(), 1);
  await ctx.settle();
  await ctx.shot('opened-after');

  // ---- your word, then edits while another chat is in front
  await word('and the fiftieth, and the hundredth');
  await has(`!/changed/.test(view.querySelector('.fvhead').textContent)`, 'nothing changed since that word');
  await word('no, wait: the twentieth too');
  await ctx.openChat(other.id);
  lines[49] = 'Claude(50);';
  lines[99] = 'Claude(100);';
  save();
  await ctx.openChat(id);
  await has(`view.textContent.includes('Claude(100)')`, 'the file as it is now');
  await has(`/2 changed/.test(view.querySelector('.fvhead').textContent)`, 'both marked, though not seen as made');
  ctx.assert.equal(await marked(), 2);

  // ---- a word and its edit in one look
  await word('the last');
  lines[199] = 'Claude(200);';
  save();
  await has(`/1 changed/.test(view.querySelector('.fvhead').textContent)`, 'the one since the last word');

  // ---- lines picked by their numbers, then two put in above them
  const spot = await ctx.evaluate(
    `(r => ({ x: r.left + 24, y: r.top + 100 }))(${view}.querySelector('.fvbody').getBoundingClientRect())`,
  );

  for (const [type, down] of [
    ['mousePressed', spot.y],
    ['mouseMoved', spot.y + 36],
    ['mouseReleased', spot.y + 36],
  ]) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: spot.x, y: down, button: 'left', buttons: 1, clickCount: 1 });
  }

  /** What the bar says is picked: [first line, last line]. */
  const picked = () =>
    ctx.evaluate(
      `[...${view}.querySelectorAll('.fvhead .tbs > *')].map(part => /^lines? (\\d+)(?:–(\\d+))?$/.exec(part.textContent)).find(Boolean)?.slice(1).filter(Boolean).map(Number)`,
    );

  await has(`/lines \\d+–\\d+/.test(view.querySelector('.fvhead').textContent)`, 'three lines picked');
  const [from, to] = await picked();

  ctx.assert.equal(to - from, 2);
  lines.unshift('// one more', '// and one');
  save();
  await has(`view.textContent.includes('// and one')`, 'the lines put in');
  ctx.assert.deepEqual(await picked(), [from + 2, to + 2], 'the same lines, by their new numbers');

  // ---- words selected, then an edit above them
  for (const type of ['mousePressed', 'mouseReleased']) {
    await ctx.send('Input.dispatchMouseEvent', {
      ...{ type, x: spot.x + 50, y: spot.y, button: 'left', buttons: 1 },
      clickCount: 2,
    });
  }

  const chosen = () => ctx.evaluate(`getSelection().toString()`);
  const words = await chosen();
  const [line] = await picked();

  ctx.assert.ok(words && line, 'a word, and its line');
  lines.unshift('// a third');
  save();
  await has(`view.textContent.includes('// a third')`, 'the line put in');
  ctx.assert.deepEqual([await chosen(), await picked()], [words, [line + 1]], 'the same words, on their line');
  await ctx.settle();
  await ctx.shot('still-picked');

  // ---- and Claude edits that line
  lines[line] = 'Claude(again);';
  save();
  await has(`view.textContent.includes('Claude(again)')`, 'the line edited');
  ctx.assert.ok(!(await picked()), 'picked no more');
  return { from, to, words, line };
}
