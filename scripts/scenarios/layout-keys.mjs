// The ⌘ keys on other keyboard layouts (2026-12-31), pressed as Chrome has them: a letter is the one the layout types,
// not the one an American keyboard has at that place. On AZERTY ⌘Z, where W is, closed the dialog or the tab the keys were
// in. A digit goes by its place, since ⌘ and AZERTY's 1 key is &, and so does a layout of other letters.
import { makeFixture } from '../fixture.mjs';

export const meta = {
  server: true,
  fixture: 'auto',
  chrome: 'a key pressed at another one’s place, which WebDriver has no way to say',
};

const CMD = 4;
const SHIFT = 8;

export default async function (ctx) {
  const { assert } = ctx;

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: '/Users/test/widgets', title: 'Keys', prompt: 'hello', reply: 'Hello.', at: new Date() },
  ]);

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${chats[0].id}"]')`, { what: 'the card' });
  await ctx.openChat(chats[0].id);

  const press = async (code, key, modifiers = CMD) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, code, key, modifiers });
    }

    await ctx.settle();
  };

  const settings = () => ctx.evaluate(`document.querySelector('#settings').open`);
  const every = () => ctx.evaluate(`!!document.querySelector('#everybox')`);

  // AZERTY: ⌘Z is KeyW, ⌘W is KeyZ, ⌘, is KeyM; its ; where the comma is
  await press('KeyM', ',');
  assert.equal(await settings(), true, '⌘, opens Settings');
  await ctx.evaluate(`document.querySelector('#stFind, #settings input[type="search"], #settings input').focus()`);
  await press('KeyW', 'z');
  assert.equal(await settings(), true, '⌘Z in its box is no ⌘W');
  await press('KeyZ', 'w');
  assert.equal(await settings(), false, '⌘W closes it');
  await press('Comma', ';');
  assert.equal(await settings(), false, 'nor is ⌘; the comma');

  // Dvorak: W's place types a comma, the comma's a w
  await press('KeyW', ',');
  assert.equal(await settings(), true, '⌘, on Dvorak');
  await press('Comma', 'w');
  assert.equal(await settings(), false, '⌘W on Dvorak');

  // ⇧⌘F by its letter: on Dvorak where Y is; F's own place types a u there
  await press('KeyF', 'u', CMD | SHIFT);
  assert.equal(await every(), false);
  await press('KeyY', 'f', CMD | SHIFT);
  assert.equal(await every(), true, '⇧⌘F on Dvorak');

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
  );

  // a Russian keyboard types no letter of these: by its place, as an American one
  await press('Comma', 'б');
  assert.equal(await settings(), true, '⌘, on a Russian keyboard');
  await press('KeyW', 'ц');
  assert.equal(await settings(), false);

  // a digit by its place
  const zoom = () => ctx.evaluate(`window.peix.prefs().chatZoom ?? 1`);

  await ctx.evaluate(`document.activeElement?.blur()`);
  await press('Equal', '=');
  const bigger = await zoom();

  await press('Digit0', 'à');
  assert.notEqual(bigger, await zoom(), '⌘0 on AZERTY: the size as it was');
}
