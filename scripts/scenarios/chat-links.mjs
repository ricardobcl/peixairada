// Links in the chat (2026-09-26): a file path in a reply — /absolute, ./relative, folder/file.ext, name.ext, one after
// Claude Code's @, each with its line — is an anchor that opens it in VS Code at that line, once the server found the
// file; a web URL is an anchor to the page (in the app, a tab of the chat). What no file is stays text, and stays where
// it was: and/or, a date, a version, a route, a domain, a file that isn't there. A name several files have is a list to
// pick from, one on a branch alone opens from it. In the drawer the same paths are links, through a provider on the terminal
// (peix.links reads a line's). What this checks is the anchors of one reply, in order, and the link on a line the fake
// claude echoes. With Zed as the editor (2026-10-13, Settings › Board › editor) the same links are zed://file ones — the
// transcript drawn again at the switch —; ⌥⌘E stays VS Code Web (Zed has no web version for the pane), ··· has the folder
// in Zed beside it, and the settings say so under the pick (2026-10-13, later). ⌥⌘V opens the folder in the external
// editor's own window (2026-10-14: VS Code itself whichever was picked; 2026-10-21: Zed's, picked).
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

const root = realpathSync(tmpDir('peix-links-'));
const cwd = join(root, 'links-repo');

const put = (...files) => {
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), `${file}\n`);
  }
};

const git = (...args) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args]);

export default async function (ctx) {
  const out = {};

  put(
    'links-repo/src/app.js',
    'links-repo/lib/x.mjs',
    'links-repo/src/y.ts',
    'links-repo/src/orders/totals.js',
    'links-repo/src/orders/index.js',
    'links-repo/src/cart/index.js',
    'links-repo/src/app/[id]/page.tsx',
    'links-repo/docs/My notes.md',
    'links-repo/.github/workflows/ci.yml',
    'notes.md',
    'a.txt',
    'out/report.json',
  );

  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'one');
  git('checkout', '-qb', 'old-report');
  put('links-repo/old/report.js');
  git('add', '.');
  git('commit', '-qm', 'two');
  git('checkout', '-q', 'main');

  const reply = [
    `See https://example.com/docs/page?x=1&y=2, then src/app.js:42 and ./lib/x.mjs, ${root}/notes.md:7:3, src/y.ts:3-9, plus .github/workflows/ci.yml and @${root}/a.txt.`,
    'Not links: and/or, km/h, 12/09/2026, v2.1/api, /api/sessions, e.g. this, node 20.11.1, github.com/acme/x.js, src/gone.js. A [file:3](src/y.ts#L3) too, a [lost one](src/gone.js) not.',
    '',
    'By name: totals.js, index.js in a sentence, `index.js:4` as code. `docs/My notes.md`, `src/app/[id]/page.tsx`, `src/orders`, `cat src/app.js now/x.y`, `old/report.js`, `session.files`.',
    '',
    '```sh',
    `cat ${root}/out/report.json`,
    '```',
  ].join('\n');

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Links', prompt: 'where is it?', reply, at: new Date() },
  ]);

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${chats[0].id}"]')`, {
    what: 'the card of the chat just written',
  });

  await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${chats[0].id}"]').click()`);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length >= 2`, { what: 'the transcript' });

  await ctx.waitFor(`document.querySelectorAll('#log a[href]').length >= 15`, { what: 'the paths looked for' });

  out.anchors = await ctx
    .evaluate(
      `JSON.stringify([...document.querySelectorAll('#log a[href]')].map(a => [a.textContent, a.getAttribute('href'), a.target]))`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.anchors,
    [
      ['https://example.com/docs/page?x=1&y=2', 'https://example.com/docs/page?x=1&y=2', '_blank'],
      ['src/app.js:42', `vscode://file${cwd}/src/app.js:42`, ''],
      ['./lib/x.mjs', `vscode://file${cwd}/lib/x.mjs`, ''],
      [`${root}/notes.md:7:3`, `vscode://file${root}/notes.md:7:3`, ''],
      ['src/y.ts:3-9', `vscode://file${cwd}/src/y.ts:3`, ''],
      ['.github/workflows/ci.yml', `vscode://file${cwd}/.github/workflows/ci.yml`, ''],
      [`${root}/a.txt`, `vscode://file${root}/a.txt`, ''],
      ['file:3', `vscode://file${cwd}/src/y.ts:3`, ''],
      ['totals.js', `vscode://file${cwd}/src/orders/totals.js`, ''],
      ['index.js:4', `vscode://file${cwd}/src/cart/index.js:4`, ''],
      ['docs/My notes.md', `vscode://file${cwd}/docs/My%20notes.md`, ''],
      ['src/app/[id]/page.tsx', `vscode://file${cwd}/src/app/%5Bid%5D/page.tsx`, ''],
      ['src/orders', `vscode://file${cwd}/src/orders`, ''],
      ['src/app.js', `vscode://file${cwd}/src/app.js`, ''],
      ['old/report.js', `vscode://file${cwd}/old/report.js`, ''],
      [`${root}/out/report.json`, `vscode://file${root}/out/report.json`, ''],
    ],
    'every file and page an anchor, in order, and nothing that only looks like one',
  );

  // a word that is no path looks as its sentence does, and an answer moves no line: the same height with none answered
  out.plain = await ctx.evaluate(`(() => {
    const lost = [...document.querySelectorAll('#log a')].find(a => a.textContent === 'src/gone.js');
    const text = lost.closest('.text'), high = text.getBoundingClientRect().height;
    const same = getComputedStyle(lost).color === getComputedStyle(lost.parentElement).color;
    const links = [...text.querySelectorAll('a[data-path][href]')], had = links.map(a => a.getAttribute('href'));
    links.forEach(a => a.removeAttribute('href'));
    const moved = text.getBoundingClientRect().height - high;
    links.forEach((a, i) => a.setAttribute('href', had[i]));
    return { same, moved };
  })()`);

  ctx.assert.deepEqual(out.plain, { same: true, moved: 0 });

  // several files of a name: a list, and the one picked opens beside; one on a branch alone opens from it, and says so
  await ctx.evaluate(`(() => {
    window.__opened = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { /^vscode:/.test(this.href) ? window.__opened.push(this.href) : click.call(this); };
    window.__link = words => [...document.querySelectorAll('#log a[href]')].find(a => a.textContent === words);
    window.__link('index.js:4').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  })()`);

  out.list = await ctx.evaluate(`[...document.querySelectorAll('#ctxm[open] button')].map(row => row.textContent)`);
  ctx.assert.deepEqual(out.list, ['src/cart/index.js', 'src/orders/index.js']);
  await ctx.shot('several');
  await ctx.evaluate(`document.querySelectorAll('#ctxm button')[1].click()`);
  const beside = `document.querySelector('.fview:not([hidden]) .fvhead')?.textContent || ''`;

  await ctx.waitFor(`/^index\\.js.*orders/.test(${beside})`, { what: 'the one picked, on a tab beside' });

  await ctx.evaluate(
    `window.__link('old/report.js').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`/^report\\.js.*on the branch old-report alone/.test(${beside})`, {
    what: 'the one of the branch',
  });

  await ctx.shot('transcript');

  if (process.platform !== 'darwin') {
    // no brew installs it there: one that is there already
    writeFileSync(join(ctx.server.dir, 'apps', 'zed'), '#!/bin/sh\n', { mode: 0o755 });
  }

  // Zed: the radio in the settings, the transcript's links drawn again for it, ··· with a row for Zed's own window
  await ctx.evaluate(`document.querySelector('#edPick [data-ed="zed"]').click()`);

  await ctx.waitFor(`!!window.peix.state().editors?.zed?.app`, {
    what: "Zed installed — the test server's fake brew, into its own apps folder",
  });

  out.zed = await ctx
    .evaluate(
      `JSON.stringify({
    pref: window.peix.prefs().editor,
    checked: [...document.querySelectorAll('#edPick [data-ed]')].map(b => b.dataset.ed + ':' + b.getAttribute('aria-checked')),
    anchors: [...document.querySelectorAll('#log a[href]')].map(a => [a.textContent, a.getAttribute('href'), a.title]),
    rows: ['#webBtn', '#edAppBtn'].map(q => document.querySelector(q + ' .lbl')?.textContent),
    said: document.querySelector('#edSay .edwhy')?.textContent || '',
  })`,
    )
    .then(JSON.parse);

  ctx.assert.equal(out.zed.pref, 'zed');
  ctx.assert.deepEqual(out.zed.checked, ['vscode:false', 'zed:true']);

  ctx.assert.deepEqual(
    out.zed.anchors.map(anchor => anchor[1]),
    out.anchors.map(anchor => anchor[1].replace(/^vscode:/, 'zed:')),
    'the same links, each a zed://file one',
  );

  ctx.assert.equal(out.zed.anchors[1][2], 'src/app.js:42');
  ctx.assert.equal(out.zed.anchors[7][2], 'src/y.ts:3', 'the [file:3](…#L3) one too');

  ctx.assert.deepEqual(
    out.zed.rows,
    ['VS Code Web', 'Its folder in Zed'],
    '··· keeps VS Code Web and adds the folder in Zed',
  );

  ctx.assert.match(
    out.zed.said,
    /^Zed opens in its own window, outside the board .* ⌥⌘E is the in-app editor/,
    'the settings say what Zed is not',
  );

  // what each opens, the browser's ways out caught: the folder in Zed followed as a link (the app hands it to the system),
  // ⌥⌘E still VS Code Web (its server asked, then its page)
  out.zed.opened = await ctx
    .evaluate(
      `(async () => {
    const seen = [], click = HTMLAnchorElement.prototype.click, open = window.open, f = window.fetch;
    HTMLAnchorElement.prototype.click = function () { seen.push(this.href); };
    window.open = u => { seen.push('window.open ' + u); };
    window.fetch = (u, o) => String(u).endsWith('/api/vscode-web') ? Promise.resolve(new Response('{"url":"http://127.0.0.1:1/"}', { headers: { 'content-type': 'application/json' } })) : f(u, o);
    try {
      document.querySelector('#edAppBtn').click();
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', key: '◊', metaKey: true, altKey: true, bubbles: true, cancelable: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'π', metaKey: true, altKey: true, bubbles: true, cancelable: true }));
      await new Promise(r => setTimeout(r, 300));
    } finally { HTMLAnchorElement.prototype.click = click; window.open = open; window.fetch = f; }
    return JSON.stringify(seen);
  })()`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.zed.opened,
    [`zed://file${cwd}`, `zed://file${cwd}`, `window.open http://127.0.0.1:1/?folder=${encodeURIComponent(cwd)}`],
    'the folder in Zed from ··· and from ⌥⌘V, the external editor, and ⌥⌘E VS Code Web as ever',
  );

  // in the drawer: the path on the line the fake echoes is a link with the same href, on the cells it occupies
  const live = ctx.fixture.chats[0];

  mkdirSync(join(live.cwd, 'src'), { recursive: true });
  writeFileSync(join(live.cwd, 'src/app.js'), 'x\n');
  await ctx.openChat(live.id);
  await ctx.evaluate(`document.querySelector('#termBtn').click()`);
  await ctx.waitPrompt();

  await ctx.evaluate(
    `document.querySelector('#termBody textarea').dispatchEvent(new InputEvent('input', { data: 'look at src/app.js:42 please', inputType: 'insertText', bubbles: true }))`,
  );

  await ctx.waitFor(`window.peix.buffer().some(l => l.includes('src/app.js:42'))`, {
    what: 'the path echoed on the screen',
  });

  // a link once the server has found the file
  await ctx.waitFor(
    `window.peix.links(window.peix.buffer().findIndex(l => l.includes('src/app.js:42')) + 1).then(links => links.length > 0)`,
    { what: 'the path found' },
  );

  out.drawer = await ctx
    .evaluate(
      `(async () => {
    const b = window.peix.buffer(), y = b.findIndex(l => l.includes('src/app.js:42')) + 1, x = b[y - 1].indexOf('src/app.js:42') + 1;
    const cwd = window.peix.session(document.querySelector('#slist > .card.active').dataset.id).cwd;
    return JSON.stringify({ y, x, cwd, links: await window.peix.links(y), blank: await window.peix.links(y + 1) });
  })()`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.drawer.links,
    [
      {
        text: 'src/app.js:42',
        href: `zed://file${out.drawer.cwd}/src/app.js:42`,
        range: {
          start: { x: out.drawer.x, y: out.drawer.y },
          end: { x: out.drawer.x + 'src/app.js:42'.length - 1, y: out.drawer.y },
        },
      },
    ],
    "the path on the screen is a link on its own cells, into the chat's folder — in Zed while it is the editor",
  );

  ctx.assert.deepEqual(out.drawer.blank, [], 'a line without one has none');
  await ctx.evaluate(`document.querySelector('#edPick [data-ed="vscode"]').click()`);

  out.drawer.back = await ctx
    .evaluate(`window.peix.links(${out.drawer.y}).then(links => JSON.stringify(links.map(l => l.href)))`)
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.drawer.back,
    [`vscode://file${out.drawer.cwd}/src/app.js:42`],
    'and VS Code again once it is picked back',
  );

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#webBtn .lbl').textContent`), 'VS Code Web');
  return out;
}
