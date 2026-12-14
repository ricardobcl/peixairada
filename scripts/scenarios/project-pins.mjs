// A project pinned (pinProject) leads ⌥⌘P's and ⌥⌘N's lists, in the order pinned, and says so in words. What this
// checks: three folders listed by their newest chat; a card's right-click pins the oldest's project, which goes to the head
// of ⌥⌘P under ALL saying `pinned` and leads ⌥⌘N's projects too; the pin outlives a reload (the server's list); the card's
// menu then unpins it and the order is the chats' again; ⌥⌘P's own switch, `pin` on the selected row only, pins and
// unpins with the picker up; the launcher pins the open chat's project, and its properties' project menu unpins and
// pins it again (2026-12-13). Everywhere it reads "Pin project <name>", beside the chat's own "Pin this chat"
// (2026-12-14).
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const now = Date.now();
  const root = realpathSync(tmpDir('peix-pins-'));
  const folder = name => join(root, name);

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: folder('gamma'), title: 'Newest, in gamma', prompt: 'hi', reply: 'Hello.', at: new Date(now - 60_000) },
    { cwd: folder('beta'), title: 'Then beta', prompt: 'hi', reply: 'Hello.', at: new Date(now - 120_000) },
    { cwd: folder('alpha'), title: 'Oldest, in alpha', prompt: 'hi', reply: 'Hello.', at: new Date(now - 180_000) },
  ]);

  const [gamma, , alpha] = chats;
  const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;

  await ctx.waitFor(`${card(alpha.id)} && ${card(gamma.id)}`, { what: 'the three folders’ cards' });
  await ctx.settle();

  const mine = ['alpha', 'beta', 'gamma'];

  // the picker's rows as they read: the name alone, and what its pin says (button or word) — this scenario's folders
  const rows = () =>
    ctx.evaluate(`[...document.querySelectorAll('#picklist .pkrow')].map(r => {
      const n = r.querySelector('.n'); if (!n) return null;
      const name = n.cloneNode(true); name.querySelectorAll('.cur').forEach(c => c.remove());
      return { name: name.textContent.trim(), pin: n.querySelector('.pkpin')?.textContent ?? ([...n.querySelectorAll('.cur')].map(c => c.textContent).find(t => t === 'pinned') || ''), pressed: n.querySelector('.pkpin')?.getAttribute('aria-pressed') ?? null, seen: n.querySelector('.pkpin') ? getComputedStyle(n.querySelector('.pkpin')).opacity : null, sel: r.classList.contains('sel') };
    }).filter(Boolean)`);

  const ours = list => list.filter(row => mine.includes(row.name));

  const openPicker = async (code = 'KeyP') => {
    await ctx.key(code);

    await ctx.waitFor(
      `document.querySelector('#pick').open && document.querySelectorAll('#picklist .pkrow').length > 2`,
      {
        what: `the picker, by ${code}`,
      },
    );

    await ctx.settle();
  };

  const closePicker = () => ctx.evaluate(`document.querySelector('#pick').close()`);
  const pins = () => ctx.evaluate(`window.peix.state().pins`);

  const menuOf = async id => {
    await ctx.evaluate(
      `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(${card(id)}.querySelector('.title'))`,
    );

    return ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(b => b.textContent)`);
  };

  const press = text =>
    ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(b => b.textContent.startsWith(${JSON.stringify(text)})).click()`,
    );

  // nothing pinned: the folders by their newest chat
  await openPicker();
  out.before = ours(await rows());

  ctx.assert.deepEqual(
    out.before.map(row => [row.name, row.pin]),
    [
      ['gamma', 'pin'],
      ['beta', 'pin'],
      ['alpha', 'pin'],
    ],
    JSON.stringify(out.before),
  );

  await closePicker();

  // a card's menu pins its project
  out.menu = await menuOf(alpha.id);

  ctx.assert.ok(
    out.menu.includes('Pin project alphafirst in ⌥⌘P and ⌥⌘N, in the order pinned'),
    JSON.stringify(out.menu),
  );

  await press('Pin project alpha');
  await ctx.waitFor(`window.peix.state().pins.includes(${JSON.stringify(folder('alpha'))})`, { what: 'alpha pinned' });

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('.note')?.textContent || ''`),
    /^alpha pinned: first in ⌥⌘P and ⌥⌘N$/,
    'said by the card',
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#prioSay').textContent`),
    'alpha pinned: first in ⌥⌘P and ⌥⌘N',
  );

  // ⌥⌘P: alpha right under ALL, saying so
  await openPicker();
  out.pinned = await rows();

  ctx.assert.deepEqual(
    out.pinned.slice(0, 2).map(row => [row.name, row.pin, row.pressed]),
    [
      ['ALL', '', null],
      ['alpha', 'pinned', 'true'],
    ],
    JSON.stringify(out.pinned),
  );

  ctx.assert.equal(out.pinned[1].seen, '1', 'the word shows on a row not selected');

  ctx.assert.deepEqual(
    ours(out.pinned).map(row => row.name),
    ['alpha', 'gamma', 'beta'],
    'the rest as they were',
  );

  await ctx.shot('picker-pinned');
  await closePicker();

  // ⌥⌘N's projects lead with it too, the word without the switch
  await openPicker('KeyN');
  out.newChat = ours(await rows());

  ctx.assert.deepEqual(
    out.newChat.map(row => [row.name, row.pin, row.pressed]),
    [
      ['alpha', 'pinned', null],
      ['gamma', '', null],
      ['beta', '', null],
    ],
    JSON.stringify(out.newChat),
  );

  await closePicker();

  // the server's: a reload keeps it
  await ctx.reload();
  await ctx.waitFor(`${card(alpha.id)}`, { what: 'the board again' });
  ctx.assert.deepEqual(await pins(), [folder('alpha')], 'still pinned after a reload');
  await openPicker();

  ctx.assert.deepEqual(
    ours(await rows()).map(row => [row.name, row.pin]),
    [
      ['alpha', 'pinned'],
      ['gamma', 'pin'],
      ['beta', 'pin'],
    ],
  );

  await closePicker();

  // the card's menu unpins it; the order is the chats' again
  out.menuPinned = await menuOf(alpha.id);

  ctx.assert.ok(
    out.menuPinned.some(text => text.startsWith('Unpin project alpha')),
    JSON.stringify(out.menuPinned),
  );

  await press('Unpin project alpha');
  await ctx.waitFor(`!window.peix.state().pins.length`, { what: 'alpha unpinned' });
  await openPicker();
  out.unpinned = ours(await rows());

  ctx.assert.deepEqual(
    out.unpinned.map(row => row.name),
    ['gamma', 'beta', 'alpha'],
    'back by its newest chat',
  );

  // ⌥⌘P's own switch: `pin` shows on the selected row alone; a click pins with the picker up, and again unpins
  const betaAt = await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].findIndex(r => r.querySelector('.pkpin')?.dataset.key === ${JSON.stringify(folder('beta'))})`,
  );

  for (let step = 0; step < betaAt; step++) {
    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))`,
    );
  }

  await ctx.settle();
  out.selected = ours(await rows());

  ctx.assert.deepEqual(
    out.selected.map(row => [row.name, row.sel, row.seen]),
    [
      ['gamma', false, '0'],
      ['beta', true, '1'],
      ['alpha', false, '0'],
    ],
    JSON.stringify(out.selected),
  );

  await ctx.shot('picker-pin-on-selected');

  const pinIn = name =>
    ctx.evaluate(
      `[...document.querySelectorAll('#picklist .pkpin')].find(b => b.dataset.key === ${JSON.stringify(folder(name))}).click()`,
    );

  await pinIn('beta');

  await ctx.waitFor(`window.peix.state().pins.includes(${JSON.stringify(folder('beta'))})`, { what: 'beta pinned' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#pick').open`), true, 'the picker stays up');
  out.switched = ours(await rows());

  ctx.assert.deepEqual(
    out.switched.map(row => [row.name, row.pin, row.sel]),
    [
      ['beta', 'pinned', true],
      ['gamma', 'pin', false],
      ['alpha', 'pin', false],
    ],
    JSON.stringify(out.switched),
  );

  await pinIn('beta');
  await ctx.waitFor(`!window.peix.state().pins.length`, { what: 'beta unpinned from the picker' });

  ctx.assert.deepEqual(
    ours(await rows()).map(row => row.name),
    ['gamma', 'beta', 'alpha'],
  );

  await closePicker();

  // the launcher: the open chat's project
  await ctx.openChat(gamma.id);
  await ctx.settle();
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', '>pin project');
  await ctx.settle();
  out.launcher = await ctx.evaluate(`[...document.querySelectorAll('#picklist .pkrow')].map(r => r.textContent)`);

  ctx.assert.match(
    out.launcher[0] || '',
    /^>?Pin project gamma — first in ⌥⌘P and ⌥⌘N, in the order pinned$/,
    JSON.stringify(out.launcher),
  );

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`window.peix.state().pins.includes(${JSON.stringify(folder('gamma'))})`, {
    what: 'gamma pinned from the launcher',
  });

  // the open chat's properties: its project's menu says the pin, and turns it
  const projectMenu = async () => {
    await ctx.evaluate(`document.querySelector('#props [data-val="project"]').click()`);
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the project’s menu in the properties' });

    return ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(b => b.textContent)`);
  };

  out.props = await projectMenu();
  ctx.assert.ok(out.props.includes('Unpin project gammaback among the rest in ⌥⌘P and ⌥⌘N'), JSON.stringify(out.props));
  await press('Unpin project');
  await ctx.waitFor(`!window.peix.state().pins.length`, { what: 'gamma unpinned from its properties' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.note')?.textContent || ''`),
    'gamma unpinned',
    'said by it',
  );

  out.propsAgain = await projectMenu();
  await ctx.shot('props-project-menu');

  ctx.assert.ok(
    out.propsAgain.includes('Pin project gammafirst in ⌥⌘P and ⌥⌘N, in the order pinned'),
    JSON.stringify(out.propsAgain),
  );

  await press('Pin project');

  await ctx.waitFor(`window.peix.state().pins.includes(${JSON.stringify(folder('gamma'))})`, {
    what: 'gamma pinned from its properties',
  });

  return out;
}
