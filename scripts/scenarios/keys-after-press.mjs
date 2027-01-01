// The keys after the mouse (2026-12-26, chat/pane-keys.js): with Claude's terminal typed in, a button of the board's
// pressed, or a menu, a panel, the settings or a tab opened and shut, left the keyboard on nothing — or on the button —,
// and the next letters were lost, a link pasted going to the list instead. What this checks, with real presses and keys:
// after each, the terminal has the keys and the next letter is in the prompt; a PR's link pasted after the settings is
// Claude's; a press on the board's ground, where a paste is the list's, still loses no letter; and a text box that has
// the keys keeps them.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const repo = join(realpathSync(tmpDir('peix-press-')), 'shop');

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'pipe' });

mkdirSync(repo, { recursive: true });
git('init', '-q', '-b', 'main');
writeFileSync(join(repo, 'one.js'), 'one\n');
git('add', '.');
git('commit', '-q', '-m', 'base');
writeFileSync(join(repo, 'one.js'), 'two\n');

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { changesScope: 'uncommitted' } };

export default async function (ctx) {
  // the fish off: its lane, the bar's middle, is bare ground then
  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: null }),
  });

  await ctx.waitFor(`!document.querySelector('.fhit')`, { what: 'the fish off' });

  const now = Date.now();

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: repo, title: 'One', prompt: 'one', reply: 'Done.', at: new Date(now - 60_000) },
    { cwd: repo, title: 'Two', prompt: 'two', reply: 'Done.', at: new Date(now - 120_000) },
  ]);

  const mouse = (type, at, button) =>
    ctx.send('Input.dispatchMouseEvent', {
      type,
      ...at,
      button: type === 'mouseMoved' ? 'none' : button,
      buttons: type === 'mousePressed' ? (button === 'right' ? 2 : 1) : 0,
      clickCount: type === 'mouseMoved' ? 0 : 1,
    });

  const pressAt = async (at, button = 'left') => {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await mouse(type, at, button);
    await ctx.settle();
  };

  const press = async (selector, button) => {
    const at = await ctx.evaluate(`(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(one => one.getClientRects().length);
      const box = el?.getBoundingClientRect();
      return box && { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    })()`);

    ctx.assert.ok(at, `${selector} is there`);
    await pressAt(at, button);
  };

  const key = async (name, code, vk) => {
    const text = name.length === 1 ? name : undefined;
    const event = { key: name, code, windowsVirtualKeyCode: vk };

    await ctx.send('Input.dispatchKeyEvent', {
      type: text ? 'keyDown' : 'rawKeyDown',
      ...event,
      ...(text && { text }),
    });

    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  };

  const esc = () => key('Escape', 'Escape', 27);
  const rail = tip => `#rail button[data-tip^="${tip}"], #rail button[title^="${tip}"]`;

  // the status bar's middle: in a short window a card's menu reaches down over its left
  const ground = () =>
    ctx
      .evaluate(
        `(box => ({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }))(document.querySelector('#sbar').getBoundingClientRect())`,
      )
      .then(at => pressAt(at));

  const holds = () =>
    ctx.evaluate(`(on => on.closest('.tbody') ? 'terminal' : on.id || on.localName)(document.activeElement)`);

  for (const { id } of chats) {
    await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the cards' });
  }

  await ctx.openChat(chats[0].id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  const WAYS = {
    '··· and Esc': async () => {
      await press('#moreBtn');
      await esc();
    },
    '··· and a press on the ground': async () => {
      await press('#moreBtn');
      await ground();
    },
    'the layout and a press on the ground': async () => {
      await press('#layoutBtn');
      await ground();
    },
    'the settings and their ×': async () => {
      await press(rail('Settings'));
      await press('#settingsClose');
    },
    'the properties, twice': async () => {
      await press('#propsBtn');
      await press('#propsBtn');
    },
    'the list, twice': async () => {
      await press(rail('The chat list'));
      await press(rail('The chat list'));
    },
    '+ Filter and Esc': async () => {
      await press('#gbar .gbb.add');
      await esc();
    },
    'a card’s menu and a press on the ground': async () => {
      await press(`#slist > .card[data-id="${chats[1].id}"]`, 'right');
      await ground();
    },
    'the cup, twice': async () => {
      await press('#sbAwake');
      await press('#sbAwake');
    },
    'the cup and Esc': async () => {
      await press('#sbAwake');
      await esc();
    },
    'the cup and a press on the ground': async () => {
      await press('#sbAwake');
      await ground();
    },
    'Skills, then the chats': async () => {
      await press(rail('Skills'));
      await press(rail('Chats'));
    },
    'the changes and their ×': async () => {
      await ctx.key('KeyD');
      await ctx.waitFor(`document.querySelector('#chg .cdiff')`, { what: 'the diff' });
      await press('.ptab.on .x');
    },
  };

  // the diff has them the same way
  await ctx.key('KeyD');
  await ctx.waitFor(`document.activeElement?.id === 'chg'`, { what: 'the diff with the keys' });
  await WAYS['the properties, twice']();
  ctx.assert.equal(await ctx.evaluate(`document.activeElement.id`), 'chg');
  await press('.ptab.on .x');

  const letter = async what => {
    await ctx.evaluate(`window.peix.xt(0).input('\\x15')`);
    await key('k', 'KeyK', 75);

    await ctx.waitFor(`window.peix.screen(0).some(row => /❯\\s*k\\s*$/.test(row))`, {
      what: `the letter after ${what}`,
    });

    await ctx.evaluate(`window.peix.xt(0).input('\\x15')`);
  };

  for (const [what, way] of Object.entries(WAYS)) {
    await ctx.evaluate(`window.peix.xt(0).focus()`);
    await way();
    ctx.assert.equal(await holds(), 'terminal', `the keys after ${what}`);
    await letter(what);
  }

  // a link pasted then is Claude's, never sent to a chat of its own
  await ctx.evaluate(`{
    window.acmePasted = [];
    const ask = window.fetch;
    window.fetch = (url, given) => (/api\\/paste/.test(url) ? (window.acmePasted.push(url), Promise.reject(new Error('no'))) : ask(url, given));
  }`);

  await WAYS['the settings and their ×']();

  await ctx.evaluate(`(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'https://github.com/acme/widgets/pull/12');
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: data }); // Firefox drops one it is made with
    document.activeElement.dispatchEvent(paste);
  })()`);

  await ctx.waitFor(`window.peix.screen(0).some(row => /❯.*widgets\\/pull\\/12/.test(row))`, {
    what: 'the link in the prompt',
  });

  ctx.assert.deepEqual(await ctx.evaluate(`window.acmePasted`), []);

  // the ground has no keys to keep, but the next letter is not lost
  await ground();
  await letter('a press on the ground');

  // a box in use keeps them: the list's own find, the launcher come and gone over it
  await press('#slist > .card.active, #slist > .card');

  await ctx.evaluate(
    `document.querySelector('#sessions').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`,
  );

  await ctx.cmd('KeyF');
  await ctx.waitFor(`document.activeElement?.closest('.fbox')`, { what: 'the find box' });
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.evaluate(`document.querySelector('#pick').close()`);
  await ctx.sleep(300);
  ctx.assert.ok(await ctx.evaluate(`!!document.activeElement.closest('.fbox')`), 'the find box has them still');
}
