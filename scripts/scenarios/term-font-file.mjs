// A picked font the canvases do not know (2026-12-12; loadTermFont, Settings › Terminal › Font). WebKit's knows the
// system's fonts alone; Chrome's knows every installed one, so here the font is installed nowhere but in the folder the
// server looks in: a real one under another name, a quarter wider. What this keeps honest: its file is had and the
// drawer's cells are its own, not the stack's; a drawer attached as the page loads tells its PTY that size first, never
// the stack's; and Default lets the file go, the grid as it was.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renamedFont } from '../fakes/fakefont.mjs';

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { settingsPane: 'term' } };

const FAMILY = 'Peix Wide Mono';

const FROM =
  process.platform === 'darwin'
    ? '/System/Library/Fonts/Monaco.ttf'
    : () => execFileSync('fc-match', ['-f', '%{file}', 'Liberation Mono'], { encoding: 'utf8' });

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];

  writeFileSync(
    join(ctx.server.dir, 'fonts', 'wide.ttf'),
    renamedFont(typeof FROM === 'string' ? FROM : FROM(), FAMILY, 1.25),
  );

  // every size a drawer's PTY is told, from the page's first line
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__sizes = []; { const send = WebSocket.prototype.send; WebSocket.prototype.send = function (data) { const message = typeof data === 'string' && JSON.parse(data); if (message?.t === 'resize') window.__sizes.push(message.cols); return send.call(this, data); }; }`,
  });

  const cell = async () => {
    await ctx.settle();
    const term = await ctx.peix('term(1)');

    ctx.assert.ok(term.screen.w <= term.body.w + 0.5, `the screen (${term.screen.w}) fits the body (${term.body.w})`);
    return { width: term.screen.w / term.cols, cols: term.cols };
  };

  const wear = async name => {
    await ctx.evaluate(
      `(() => { const s = document.querySelector('#termFont'); s.value = '*other'; s.dispatchEvent(new Event('change', { bubbles: true })); const box = document.querySelector('#termFontOther'); box.value = ${JSON.stringify(name)}; box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`,
    );
  };

  // the faces the board added by script: the page's own in its CSS (Graphite's Inter) aside
  const added = `[...document.fonts].filter(face => face.family.replace(/"/g, '') !== 'Inter Variable')`;
  const faces = () => ctx.evaluate(`${added}.map(face => face.family.replace(/"/g, '')).join()`);

  await ctx.openChat(chat.id);
  await ctx.key('KeyT'); // ⌥⌘T: a zsh beside the chat
  await ctx.waitFor(`window.peix.grid(1).cols`, { what: 'a zsh beside the chat' });
  const before = await cell();

  await wear(FAMILY);
  await ctx.waitFor(`${added}.length === 1`, { what: "the font's file" });
  await ctx.waitFor(`window.peix.grid(1).cols < ${before.cols}`, { what: 'the drawer in wider cells' });
  const worn = await cell();

  ctx.assert.equal(await faces(), FAMILY, 'registered under its own name');
  ctx.assert.ok(Math.abs(worn.width - 9) < 0.1, `a 12 px cell of its own, 9 px wide: ${worn.width}`);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#termFontSay').textContent`),
    '',
    'nothing to say of it',
  );

  // a page that loads with it: the PTY told its size and no other. Attached is the holder's screen in and nothing held,
  // not a count of sizes: a screen saved at the size the page tells is not nudged, so that one size is all that goes
  await ctx.reload();
  await ctx.openChat(chat.id);

  await ctx.waitFor(
    `window.__sizes.length > 0 && window.peix.fits(1).some(note => note.ev === 'snap') && !window.peix.grid(1).refits`,
    { what: 'the zsh attached and sized' },
  );

  const again = await cell();

  ctx.assert.equal(again.cols, worn.cols, 'the same grid after a reload');

  ctx.assert.deepEqual(
    await ctx.evaluate(`[...new Set(window.__sizes)]`),
    [worn.cols],
    "no size told the PTY but the font's",
  );

  // Default: its file let go, the grid as it was
  await ctx.evaluate(
    `(() => { const s = document.querySelector('#termFont'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );

  await ctx.waitFor(`${added}.length === 0`, { what: 'the file let go' });
  await ctx.waitFor(`window.peix.grid(1).cols === ${before.cols}`, { what: 'the grid as it was' });
  return { before, worn };
}
