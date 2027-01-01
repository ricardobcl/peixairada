// A chat's icon and colour (2026-12-11, round XXXIV). Two chats in a project with a colour. The header's mark opens one
// popover, the cursor in its search: This chat's swatch paints its card and header and leaves the other card in the
// project's; its title's words come first; "bug" ⏎ is the first found, an emoji typed is taken at once, and the popover
// stays; All of the project paints the other card; ⌀ lets the chat's own go; No icon takes it off and wins over Icons
// from titles, and pressed again lets the title choose; one skin tone is kept; More… says the Mac's keys in a browser;
// Esc closes it, a card's menu opens it there, a press outside closes it; ⌥⌘L has Icon… and Colour…; an emoji at a
// title's start is its icon.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const cwd = join(tmpDir('peix-look-'), 'look-repo');
const PROJECT = '#2f7fd8';
const BLUE = '#3b7ddd';
const GREEN = '#2e9e6a';

mkdirSync(cwd, { recursive: true });

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const now = Date.now();

  const put = (path, body) =>
    ctx.server.api(path, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  await put('api/config', { projects: { 'look-repo': { color: PROJECT } } });

  const [one, two] = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Fix the login bug', prompt: 'paint it', reply: 'painted', at: new Date(now - 60_000) },
    { cwd, title: 'Beta', prompt: 'leave it', reply: 'left', at: new Date(now - 120_000) },
  ]).chats;

  const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;
  const repoOf = id => ctx.evaluate(`${card(id)}?.style.getPropertyValue('--repo')`);
  const server = async id => (await ctx.server.api('api/sessions')).body.sessions.find(session => session.id === id);
  const pop = `document.querySelector('#lookPop')`;

  const swatchOf = hex =>
    ctx.evaluate(`document.querySelector('#lkSw [data-color="${hex}"]').style.getPropertyValue('--s')`);

  const click = selector => ctx.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);

  const enter = () =>
    ctx.evaluate(
      `document.querySelector('#lkQ').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

  await ctx.waitFor(`${card(one.id)}?.style.getPropertyValue('--repo') === '${PROJECT}' && ${card(two.id)}`, {
    what: "both cards in the project's colour",
    timeout: 10_000,
  });

  await ctx.openChat(one.id);
  await ctx.settle();

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#shead .sq.pick').classList.contains('lk')`),
    false,
    'a plain square to begin with',
  );

  // 1 · the mark: the popover, the cursor in its search, its title's words first, every emoji below
  await click('#shead .sq.pick');

  await ctx.waitFor(`${pop}.open && document.activeElement === document.querySelector('#lkQ')`, {
    what: 'the popover, its search focused',
  });

  await ctx.waitFor(`document.querySelectorAll('#lkGrid .lke').length > 1900`, {
    what: 'every emoji',
    timeout: 10_000,
  });

  await ctx.waitFor(`document.querySelector('#lkTop').textContent.includes('For this title')`, {
    what: "its title's row",
  });

  out.open = await ctx.evaluate(`({
    seg: [...document.querySelectorAll('#lkSeg button')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? ' ✓' : '')),
    swatches: [...document.querySelectorAll('#lkSw .lksw')].map(b => b.getAttribute('aria-label')),
    title: [...document.querySelectorAll('#lkTop .lkcells')][0]?.textContent,
    groups: document.querySelectorAll('#lkGrid section').length,
    cells: document.querySelectorAll('#lkGrid .lke').length,
  })`);

  ctx.assert.deepEqual(out.open.seg, ['This chat ✓', 'All of look-repo (2)'], JSON.stringify(out.open.seg));

  ctx.assert.deepEqual(out.open.swatches.slice(1, 9), [
    'red',
    'orange',
    'yellow',
    'green',
    'cyan',
    'blue',
    'purple',
    'pink',
  ]);

  ctx.assert.equal(out.open.swatches.length, 10, '⌀, the eight and ＋');
  ctx.assert.equal(out.open.title, '🩹🔑🐛', 'fix, login, bug');
  ctx.assert.equal(out.open.groups, 9);
  await ctx.settle();
  await ctx.shot('popover');

  // 2 · This chat's blue: its card and header, the other card in the project's; the popover stays
  await click(`#lkSw [data-color="${BLUE}"]`);
  const blue = await swatchOf(BLUE);

  await ctx.waitFor(`${card(one.id)}.style.getPropertyValue('--repo') === '${blue}'`, { what: 'its card in blue' });
  ctx.assert.equal(await repoOf(two.id), PROJECT, "the other card keeps the project's");

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#chat').style.getPropertyValue('--repo')`),
    blue,
    'the header and tabs',
  );

  ctx.assert.equal(await ctx.evaluate(`${pop}.open`), true, 'the popover stays');
  await waitFor(async () => (await server(one.id)).color === BLUE, { what: 'kept by the server' });

  // 3 · "bug" ⏎: the first found; an emoji typed: at once, the box emptied
  await ctx.fill('#lkQ', 'bug');

  out.bug = await ctx.evaluate(
    `[...document.querySelectorAll('#lkGrid .lke')].slice(0, 4).map(b => b.textContent).join('')`,
  );

  ctx.assert.ok(out.bug.startsWith('🐛'), out.bug);
  await ctx.shot('search');
  await enter();

  await ctx.waitFor(`document.querySelector('#shead .sq.pick.lk')?.textContent === '🐛'`, {
    what: 'the mark is its icon',
  });

  ctx.assert.equal(
    await ctx.evaluate(`${card(one.id)}.querySelector('.title .cic')?.textContent`),
    '🐛',
    'before its title on the card',
  );

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('#shead h2 .t .cic')`),
    false,
    'not again before the header title',
  );

  ctx.assert.equal(await ctx.evaluate(`!!${card(two.id)}.querySelector('.cic')`), false, 'that chat alone');

  await ctx.fill('#lkQ', '🧪');
  await ctx.waitFor(`document.querySelector('#shead .sq.pick.lk')?.textContent === '🧪'`, { what: 'the typed one' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#lkQ').value`), '', 'the box emptied');
  await waitFor(async () => (await server(one.id)).icon === '🧪', { what: 'the icon kept by the server' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#lkTop .lkcells:last-of-type .lke[aria-pressed="true"]')?.textContent`),
    '🧪',
    'Recent, the one it wears pressed',
  );

  // 4 · All of the project: the other card green, this one keeps its own blue
  await click('#lkSeg [data-scope="project"]');
  await click(`#lkSw [data-color="${GREEN}"]`);
  const green = await swatchOf(GREEN);

  await ctx.waitFor(`${card(two.id)}.style.getPropertyValue('--repo') === '${green}'`, {
    what: 'the project in green',
  });

  ctx.assert.equal(await repoOf(one.id), blue, 'its own over the project’s');

  await waitFor(async () => (await ctx.server.api('api/config')).body.projects['look-repo']?.color === GREEN, {
    what: 'in the setup',
  });

  // 5 · ⌀ on This chat: its own goes, the project's green on it
  await click('#lkSeg [data-scope="chat"]');
  await click('#lkSw .lksw.none');

  await ctx.waitFor(`${card(one.id)}.style.getPropertyValue('--repo') === '${green}'`, {
    what: "back to the project's",
  });

  await waitFor(async () => (await server(one.id)).color === null, { what: 'its own let go' });

  // 6 · the skin tone kept, and More… in a browser
  await click('#lkTone');

  await ctx.waitFor(`document.querySelector('#lkGrid .lke[aria-label="waving hand"]')?.textContent === '👋🏻'`, {
    what: 'a skin tone',
  });

  await click('#lkMore');
  ctx.assert.match(await ctx.evaluate(`document.querySelector('#lkHint').textContent`), /⌃⌘Space/);
  ctx.assert.equal(await ctx.evaluate(`document.activeElement.id`), 'lkQ', 'the search focused for it');

  // 7 · No icon, over Icons from titles; pressed again, the title chooses
  await click('#lkNone');

  await ctx.waitFor(`!document.querySelector('#shead .sq.pick.lk') && !${card(one.id)}.querySelector('.cic')`, {
    what: 'no icon',
  });

  await waitFor(async () => (await server(one.id)).iconFrom === 'none', { what: 'none on purpose' });

  await ctx.waitFor(`document.querySelector('#lkNone').getAttribute('aria-pressed') === 'true'`, {
    what: 'No icon pressed',
  });

  await ctx.shot('no-icon');
  await put('api/auto-icons', { on: true });
  await ctx.waitFor(`document.querySelector('#autoIcons').checked`, { what: "Settings' switch follows" });
  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(`!!${card(one.id)}.querySelector('.cic')`), false, 'No icon wins');
  await click('#lkNone');

  await ctx.waitFor(`${card(one.id)}.querySelector('.cic')?.textContent === '🩹'`, {
    what: "its title's icon once let go",
  });

  // 8 · Esc closes it, the focus back where it was
  await ctx.evaluate(
    `document.querySelector('#lkQ').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`!${pop}.open`, { what: 'closed by Esc' });

  // Firefox lets go of a shut dialog's focus a frame later
  await ctx.waitFor(`!document.querySelector('#lookPop').contains(document.activeElement)`, {
    what: 'the focus back where it was',
  });

  // 9 · a card's menu: Icon and colour… opens it there; a press outside closes it
  await ctx.evaluate(
    `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(${card(two.id)}.querySelector('.title'))`,
  );

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(b => (b.querySelector('.ct')?.textContent || b.textContent).startsWith('Icon and colour…')).click()`,
  );

  await ctx.waitFor(`${pop}.open`, { what: 'the popover from the card' });

  out.fromCard = await ctx.evaluate(
    `({ pop: ${pop}.getBoundingClientRect().top, card: ${card(two.id)}.getBoundingClientRect().top })`,
  );

  ctx.assert.ok(Math.abs(out.fromCard.pop - out.fromCard.card) < 60, JSON.stringify(out.fromCard));

  await ctx.evaluate(
    `document.querySelector('#log').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))`,
  );

  await ctx.waitFor(`!${pop}.open`, { what: 'closed by a press outside' });

  // 10 · ⌥⌘L: Icon… and Colour…
  await ctx.key('KeyL');
  await ctx.fill('#pickq', '>colour');

  out.launcher = await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].map(r => r.textContent.trim())`,
  );

  ctx.assert.ok(
    out.launcher.some(row => row.includes('Colour… — ')),
    JSON.stringify(out.launcher),
  );

  await ctx.fill('#pickq', '>icon');

  out.launcher = await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].map(r => r.textContent.trim())`,
  );

  ctx.assert.ok(
    out.launcher.some(row => row.includes('Icon… 🩹')),
    JSON.stringify(out.launcher),
  );

  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // 11 · an emoji at a title's start is its icon, off the title
  await put(`api/sessions/${two.id}/title`, { title: '🚀 Ship it' });

  await ctx.waitFor(`${card(two.id)}.querySelector('.title')?.textContent === '🚀Ship it'`, {
    what: "the title's emoji as its icon",
  });

  await ctx.settle();
  await ctx.shot('title-icon');
  return out;
}
