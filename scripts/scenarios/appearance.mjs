// The appearance (2026-10-12; one look in two halves, Graphite's, since 2026-12-13): Settings › Appearance (Auto · Dark ·
// Light) picks the half, whatever macOS shows. A project painted blue in the setup and a chat in it. What this checks:
// Dark wears Graphite's dark half — the root's data-theme, its tokens (tokens.css's), the frame round the chat its
// darkest, the drawer's selection the accent as xterm reads one — and the blue project its own blue, as set; Light, picked
// from Settings, spreads in a circle from its button and stays light in a dark system; a reload keeps it, and the first
// paint is it (the head's script); Auto follows macOS both ways. Settings has no theme to pick and ⌥⌘Y, the PRs place's key now, no grid. A board
// saved with a theme of the families, the slots or your own themes has them dropped, as every key the prefs literal does
// not declare: Graphite is worn.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-appearance-');
const cwd = join(dir, 'blue-repo');

const BLUE = '#3b7ddd';

mkdirSync(cwd, { recursive: true });

export const meta = { realMotion: true, server: true, fixture: 'auto', prefs: { skinFollow: false, look: 'dark' } }; // Dark: the harness follows the system

export default async function (ctx) {
  const out = {};

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projects: { 'blue-repo': { color: BLUE } } }),
  });

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'A blue chat',
      prompt: 'paint it',
      reply: 'Painted.\n\n```js\nconst blue = 1;\n```',
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const [chat] = chats;

  const media = dark =>
    ctx.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }],
    });

  const root = property =>
    ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(property)}).trim()`);

  const worn = () => ctx.evaluate(`(({ theme, frame }) => [theme, frame])(document.documentElement.dataset)`);

  const repo = () =>
    ctx.evaluate(
      `document.querySelector('#slist > .card[data-id="${chat.id}"]')?.style.getPropertyValue('--repo') || null`,
    );

  const prefs = async (...keys) => {
    const stored = await ctx.peix('prefs()');

    return Object.fromEntries(keys.map(key => [key, stored[key] ?? null]));
  };

  const grounds = () =>
    ctx.evaluate(
      `['body', '#sessions', '#sbar', '#chat'].map(s => getComputedStyle(document.querySelector(s)).backgroundColor)`,
    );

  // a real press, the mouse's, so the focus is the page's
  const press = async el => {
    const at = await ctx.evaluate(
      `(b => (r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }))(b.getBoundingClientRect()))(${el})`,
    );

    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', {
        type,
        x: at.x,
        y: at.y,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: 1,
      });
    }

    return at;
  };

  await media(true);

  await ctx.waitFor(
    `document.querySelector('#slist > .card[data-id="${chat.id}"]')?.style.getPropertyValue('--repo') === '${BLUE}'`,
    { what: "the project's blue", timeout: 10000 },
  );

  await ctx.openChat(chat.id);
  await ctx.settle();

  // Dark: Graphite's dark half, framed in its darkest, the project as set
  ctx.assert.deepEqual(await worn(), ['dark', 'dark'], 'Graphite, dark');
  ctx.assert.deepEqual([await root('--bg'), await root('--frame')], ['#121110', '#0b0a09'], 'its ground and its frame');

  ctx.assert.equal(
    await root('--term-sel'),
    'rgba(224, 138, 104, 0.3)',
    'the drawer’s selection the accent at 30 %, written as xterm reads one: it parses no color-mix(), and drew none',
  );

  ctx.assert.deepEqual(
    await grounds(),
    ['rgb(11, 10, 9)', 'rgb(11, 10, 9)', 'rgb(11, 10, 9)', 'rgb(18, 17, 16)'],
    'the frame — the window, the list, the status bar —, the chat a sheet in it',
  );

  ctx.assert.equal(await repo(), BLUE, 'the blue project its own blue');
  out.dark = await ctx.shot('dark');

  // Settings › Appearance: the three, and no theme to pick
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stLook').click()`);
  await ctx.waitFor(`!document.querySelector('#spLook').hidden`, { what: 'Appearance' });

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[document.querySelector('#lookPick [aria-checked="true"]')?.dataset.look, document.querySelector('#lookSay').textContent, !!document.querySelector('#themeRow, #themeBtn, #themes')]`,
    ),
    ['dark', 'Dark, whatever macOS shows', false],
    'Dark picked, said, and no theme row',
  );

  // Light from its button: the new look spreads in a circle from it
  await ctx.settle();
  const spreads = () => ctx.evaluate(`window.peix.motion().filter(m => m.kind === 'look').length`);
  const before = await spreads();
  const from = await press(`document.querySelector('#lookPick [data-look="light"]')`);

  await ctx.waitFor(`document.getAnimations().some(a => a.id === 'reveal-look')`, {
    what: 'the circle',
    timeout: 3000,
  });

  const centre = await ctx.evaluate(
    `(a => /at ([\\d.]+)px ([\\d.]+)px/.exec(a.effect.getKeyframes()[0].clipPath).slice(1).map(Number))(document.getAnimations().find(a => a.id === 'reveal-look'))`,
  );

  ctx.assert.ok(
    Math.hypot(centre[0] - from.x, centre[1] - from.y) < 1.5,
    `from the button: ${centre} for ${JSON.stringify(from)}`,
  );

  await ctx.waitFor(`document.documentElement.dataset.theme === 'light'`, { what: 'Light' });
  await ctx.settle();
  ctx.assert.equal(await spreads(), before + 1, 'one spread');
  ctx.assert.deepEqual(await worn(), ['light', 'light'], 'Graphite, light, in a dark system');
  ctx.assert.deepEqual([await root('--bg'), await root('--frame')], ['#fbfaf7', '#f1f0ec'], 'its ground and its frame');
  ctx.assert.deepEqual(await prefs('look', 'skinFollow'), { look: 'light', skinFollow: false });
  out.settings = await ctx.shot('settings-light');
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // ⌥⌘Y opens no grid of themes: it is the PRs place's key (2026-12-14; nothing's, since the themes went)
  ctx.assert.equal(await ctx.evaluate(`window.peixKey('KeyY', 'altcmd')`), true, '⌥⌘Y is taken');

  ctx.assert.equal(
    await ctx.evaluate(
      `document.querySelector('#sessions').classList.contains('prs') && !document.querySelector('dialog[open]')`,
    ),
    true,
    'by the PRs place, and no dialog opens',
  );

  await ctx.evaluate(`window.peixKey('KeyY', 'altcmd')`);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#sessions').classList.contains('prs')`),
    false,
    'and back',
  );

  // a reload keeps it, and the head's script paints the first frame in it
  await ctx.reload();
  ctx.assert.deepEqual(await worn(), ['light', 'light'], 'light after a reload');

  out.head = JSON.parse(
    await ctx.evaluate(`JSON.stringify((src => [[{ look: 'light' }, true], [{ look: 'dark' }, false], [{ skinFollow: true }, true], [{ skinFollow: true }, false], [{}, true]].map(([p, dark]) => {
    const doc = { documentElement: { dataset: {} } };
    new Function('localStorage', 'matchMedia', 'document', src)({ getItem: () => JSON.stringify(p) }, () => ({ matches: dark }), doc);
    return doc.documentElement.dataset.theme;
  }))(document.head.querySelector('script').textContent))`),
  );

  ctx.assert.deepEqual(
    out.head,
    ['light', 'dark', 'dark', 'light', 'dark'],
    'the first paint: the half picked, else macOS’s',
  );

  // Auto follows macOS, both ways
  await ctx.evaluate(`document.querySelector('#lookPick [data-look="auto"]').click()`);
  await ctx.waitFor(`window.peix.prefs().skinFollow === true`, { what: 'Auto' });
  await ctx.waitFor(`document.documentElement.dataset.theme === 'dark'`, { what: 'macOS’s dark' });
  await media(false);
  await ctx.waitFor(`document.documentElement.dataset.theme === 'light'`, { what: 'macOS turned light' });
  await media(true);
  await ctx.waitFor(`document.documentElement.dataset.theme === 'dark'`, { what: 'and dark again' });

  // a board from before: a theme of the families, the slots, your own themes and edits — dropped, Graphite worn
  await ctx.evaluate(
    `(k => localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) || '{}'), skinFollow: false, look: 'dark', theme: 'nord', skin: 'own-dark', skinDark: 'nord', themesMade: { harbour: { name: 'Harbour' } }, themeEdits: { nord: {} } })))('peixairada-prefs')`,
  );

  await ctx.reload();
  ctx.assert.deepEqual(await worn(), ['dark', 'dark'], 'Graphite, whatever theme was saved');

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `(p => ['theme', 'skin', 'skinDark', 'themesMade', 'themeEdits'].filter(k => k in p))(JSON.parse(localStorage.getItem('peixairada-prefs')))`,
    ),
    [],
    'saved without them',
  );

  return out;
}
