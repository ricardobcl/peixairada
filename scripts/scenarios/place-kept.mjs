// Where you were reading a file or a diff is where you are after its pane goes (⌘0), after a reload of the board, and,
// for a file, after ⇧⌘T; a log that was followed at its end is at its new end, and stays at it as its pane grows shorter.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { changesScope: 'uncommitted' } };

const repo = join(realpathSync(tmpDir('peix-place-kept-')), 'shop');
const rows = word => `${Array.from({ length: 600 }, (_, at) => `${word}(${at + 1});`).join('\n')}\n`;

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

mkdirSync(join(repo, 'src'), { recursive: true });
writeFileSync(join(repo, 'src/cart.js'), rows('add'));
writeFileSync(join(repo, 'src/run.log'), rows('ran'));
git('init', '-q', '-b', 'main');
git('add', '.');
git('commit', '-qm', 'base');
writeFileSync(join(repo, 'src/cart.js'), rows('sum'));

export default async function (ctx) {
  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: repo, title: 'The cart', prompt: 'x', reply: 'See src/cart.js and src/run.log.', at: new Date() },
  ]);

  const [{ id }] = chats;
  const FILE = '.fview:not([hidden]) .fvbody';
  const DIFF = '#chg:not([hidden]) .cdiff';
  const topOf = sel => ctx.evaluate(`Math.round(document.querySelector(${JSON.stringify(sel)})?.scrollTop ?? -1)`);

  const there = (sel, js) =>
    ctx.waitFor(`(at => at && at.clientHeight && (${js}))(document.querySelector(${JSON.stringify(sel)}))`, {
      what: `${sel}: ${js}`,
    });

  /** A file's or the diff's tab in front, scrolled to `top`, its pane the one with the keys. */
  const readAt = async (sel, top) => {
    await there(sel, `at.scrollHeight > ${top + 2000}`);
    await ctx.evaluate(`document.querySelector(${JSON.stringify(sel)}).scrollTop = ${top}`);
    await ctx.settle();
    ctx.assert.equal(await topOf(sel), top);
  };

  const open = name =>
    ctx.evaluate(
      `[...document.querySelectorAll('#log a[data-path]')].find(at => at.dataset.path === '${name}').click()`,
    );

  const front = key => ctx.evaluate(`document.querySelector('.ptab[data-tab="${key}"]').click()`);

  await ctx.waitFor(`window.peix.session('${id}')`, { what: 'the chat' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelectorAll('#log a[data-path][href]').length === 2`, { what: 'the paths found' });

  // ---- the diff: one pane, then a reload
  await ctx.key('KeyD');
  await readAt(DIFF, 3000);
  await ctx.cmd('Digit0');
  await ctx.waitFor(`!window.peix.state().split`, { what: 'one pane' });
  await there(DIFF, 'true');
  ctx.assert.equal(await topOf(DIFF), 3000, 'the diff in the pane that is left');
  await ctx.reload();
  await there(DIFF, 'at.scrollHeight > 5000');
  await ctx.settle();
  ctx.assert.equal(await topOf(DIFF), 3000, 'the diff after a reload');

  // ---- a file: the same, opened at a line, and closed
  await front('chat');
  await ctx.cmd('Digit2');
  await ctx.waitFor(`document.querySelectorAll('#log a[data-path][href]').length === 2`, { what: 'the paths again' });
  await open('src/cart.js');
  await readAt(FILE, 4000);
  await ctx.cmd('Digit0');
  await ctx.waitFor(`!window.peix.state().split`, { what: 'one pane again' });
  await there(FILE, 'true');
  ctx.assert.equal(await topOf(FILE), 4000, 'the file in the pane that is left');
  const file = `file:${join(repo, 'src/cart.js')}`;

  await front('chat'); // out of sight as the page goes
  await ctx.reload();
  await front(file);
  await there(FILE, 'at.scrollHeight > 6000');
  await ctx.settle();
  ctx.assert.equal(await topOf(FILE), 4000, 'the file after a reload');
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="${file}"] .x').click()`);
  await ctx.waitFor(`!document.querySelector('.fview:not([hidden])')`, { what: 'the file closed' });

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', key: 't', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
  );

  await there(FILE, 'at.scrollHeight > 6000');
  await ctx.settle();
  ctx.assert.equal(await topOf(FILE), 4000, 'the file by ⇧⌘T');

  // ---- a log at its end goes on from its end
  await front('chat');
  await ctx.waitFor(`document.querySelectorAll('#log a[data-path][href]').length === 2`, { what: 'the paths again' });
  await open('src/run.log');
  await there(FILE, 'at.scrollTop + at.clientHeight >= at.scrollHeight - 2');
  await ctx.settle();
  appendFileSync(join(repo, 'src/run.log'), rows('again'));
  await ctx.reload();
  await there(FILE, `at.textContent.includes('again(600)')`);
  await there(FILE, 'at.scrollTop + at.clientHeight >= at.scrollHeight - 2');

  const height = px =>
    ctx.send('Emulation.setDeviceMetricsOverride', { width: 1700, height: px, deviceScaleFactor: 0, mobile: false });

  await height(820);
  await there(FILE, 'at.clientHeight < 700');
  await there(FILE, 'at.scrollTop + at.clientHeight >= at.scrollHeight - 2');
  await readAt(FILE, 3000); // off its end, it is followed no more
  await height(700);
  await there(FILE, 'at.clientHeight < 580');
  await ctx.settle();
  ctx.assert.equal(await topOf(FILE), 3000, 'a log you scrolled up, in a shorter pane');
  return { ok: true };
}
