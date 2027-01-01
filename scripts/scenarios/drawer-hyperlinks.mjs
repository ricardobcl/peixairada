// A link Claude Code writes in a drawer, clicked (2026-11-25): it writes every one as an OSC 8 hyperlink — a markdown
// link's words, a bare URL, a PR's —, and xterm asks its own provider for those before the web-links addon. Without a
// `linkHandler` that provider has only confirm() and window.open(), both a no in the app's view: no click on a link in a
// drawer opened anything. The fake claude draws such links (FAKE_SCREEN) with mouse tracking on, as the real one's full
// screen does; the app's bridge is faked as in links-out.mjs. What this checks: a page off the board's sites goes to the
// browser (`external`), a PR opens on its tab, and nothing asks confirm(). And a press on a link is the board's alone
// (term-links.js's guardLinks): Claude, which has the mouse, is sent nothing of it, whatever key is held; a double-click
// opens it once, a right-click not at all, and a press that moves is a drag of Claude's, from where it began. A Slack
// link with ⌥ held is Slack's app's, as anywhere else.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

const link = (url, words) => `\x1b]8;;${url}\x07${words}\x1b]8;;\x07`;
const THREAD = 'https://acme.slack.com/archives/C0PAYMENTS1/p1766500000000100';
const screen = join(tmpDir(), 'screen.json');

writeFileSync(
  screen,
  JSON.stringify({
    screen: [
      '\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1006h',
      `⏺ See ${link('https://example.com/docs', 'the docs')} for it.`,
      `⏺ Opened ${link('https://github.com/acme/repo-a/pull/12', 'PR twelve')} on GitHub.`,
      `⏺ Asked in ${link(THREAD, 'the thread')} too.`,
      '',
    ],
  }),
);

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { FAKE_SCREEN: screen, FAKE_TUI: 'fullscreen' },
  prefs: { pagesOut: true, boardSites: ['github.com'] },
};

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;
  const out = {};

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.__confirms = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };
      window.confirm = m => (window.__confirms.push(String(m)), false);`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.evaluate(`document.querySelector('#termBtn').click()`);
  await ctx.waitFor(`window.peix.screen().some(r => r.includes('twelve'))`, { what: 'the links on the screen' });

  // the drawer at its size, and still: the attach's fit and nudge each draw every row again, which drops the link under
  // the pointer — a click then is on nothing
  for (let last = '', same = 0, startedAt = Date.now(); same < 3; await ctx.sleep(200)) {
    const grid = await ctx.evaluate(`JSON.stringify(window.peix.grid())`);

    same = grid === last ? same + 1 : 0;
    last = grid;
    if (Date.now() - startedAt > 15_000) throw new Error(`the drawer never still: ${grid}`);
  }

  await ctx.settle();

  const outs = () =>
    ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === 'external').map(m => m.url))`).then(JSON.parse);

  // a press and a release on a link's words, the pointer moved there first, as a hand does
  const click = async (words, { button = 'left', modifiers = 0, clicks = 1, dragTo = 0 } = {}) => {
    const at = await ctx
      .evaluate(
        `(() => {
      const rows = window.peix.screen(), y = rows.findIndex(r => r.includes(${JSON.stringify(words)}));
      const x = rows[y].indexOf(${JSON.stringify(words)}) + 1, s = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
      const g = window.peix.grid();
      return JSON.stringify({ x: s.left + (x + 0.5) * s.width / g.cols, y: s.top + (y + 0.5) * s.height / g.rows });
    })()`,
      )
      .then(JSON.parse);

    // xterm drops the link under the pointer when its row is drawn again (the attach's repaint): moved onto it until
    // the pointer says it is on one
    for (let attempt = 0; ; attempt++) {
      for (const dx of [-30, 0]) {
        await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + dx, y: at.y });
      }

      await ctx.sleep(100);
      if (await ctx.evaluate(`!!document.querySelector('#termBody .xterm-screen.xterm-cursor-pointer')`)) break;
      if (attempt === 50) throw new Error(`the pointer never on the link ${words}`);
    }

    await ctx.evaluate(`window.__sent = []; 0`);

    for (let count = 1; count <= clicks; count++) {
      const press = { x: at.x, y: at.y, button, modifiers, clickCount: count };

      await ctx.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...press });

      for (const dx of dragTo ? [dragTo / 2, dragTo] : []) {
        await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + dx, y: at.y, button, buttons: 1 });
      }

      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...press, x: at.x + dragTo });
    }

    await ctx.sleep(150);
    // what Claude was sent of the button: an SGR report, the pointer's moves (35 and the keys held) left out
    return ctx
      .evaluate(`JSON.stringify(window.__sent.join('').match(/\\x1b\\[<\\d+;\\d+;\\d+[Mm]/g) || [])`)
      .then(JSON.parse)
      .then(reports => reports.filter(report => (Number(report.match(/<(\d+)/)[1]) & 35) !== 35));
  };

  await ctx.evaluate(`window.peix.xt(0).onData(data => window.__sent?.push(data)); 0`);

  out.toClaude = await click('docs'); // one word: the renderer's spaces are no-break ones
  out.docs = await outs();
  ctx.assert.deepEqual(out.docs, ['https://example.com/docs'], "a page off the board's sites goes to the browser");

  ctx.assert.deepEqual(out.toClaude, [], 'and Claude is sent nothing of the press');

  // ⌥, ⌘ and ⇧ held: the board's too
  for (const modifiers of [1, 4, 8]) {
    ctx.assert.deepEqual(await click('docs', { modifiers }), [], `nothing of it with modifiers ${modifiers}`);
  }

  ctx.assert.equal((await outs()).length, 4, 'each opened it once');
  await click('docs', { clicks: 2 });
  ctx.assert.equal((await outs()).length, 5, 'a double-click opens it once');

  // a drag that starts on the link: Claude's, from its press to its release, and nothing opens
  out.drag = await click('docs', { dragTo: 60 });
  ctx.assert.match(out.drag[0] || '', /<0;\d+;\d+M$/, 'the press handed on, where it was made');
  ctx.assert.match(out.drag.at(-1) || '', /<0;\d+;\d+m$/, 'and its release');
  await click('docs', { button: 'right' });
  ctx.assert.equal((await outs()).length, 5, 'neither a drag nor a right-click opens it');

  await ctx.evaluate(`document.querySelector('#slackOn').click()`);
  await ctx.sleep(300);
  await click('thread');
  const log = ctx.server.env.FAKE_MACOPEN_LOG;

  for (let tries = 0; !existsSync(log) && tries < 50; tries++) await ctx.sleep(40);
  const address = JSON.parse(readFileSync(log, 'utf8').trim()).at(-1);

  if (process.platform === 'darwin') {
    ctx.assert.match(address, /^slack:\/\/channel\?id=C0PAYMENTS1&message=1766500000\.000100&/, 'Slack’s app');
  } else ctx.assert.equal(address, THREAD, 'a Linux names no app');

  await click('twelve');

  await ctx.waitFor(`window.peix.state().tab === 'gh:https://github.com/acme/repo-a/pull/12'`, {
    what: 'the PR on its tab',
  });

  ctx.assert.equal((await outs()).length, 5, 'the PR stayed in the board');
  out.confirms = await ctx.evaluate(`JSON.stringify(window.__confirms)`).then(JSON.parse);
  ctx.assert.deepEqual(out.confirms, [], 'nothing asked first');
  return out;
}
