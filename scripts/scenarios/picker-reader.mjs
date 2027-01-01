// The pickers to a screen reader (2026-12-31), by Chrome's own accessibility tree: the dialog and its list say which picker
// it is, the box is a combobox standing on a row, each ↓ moves it to the next, the one ⏎ takes, and a row's name is its
// words without its buttons (the project's pin, the ✕ that takes it off the board). Nothing found, it stands on none.
import { makeFixture } from '../fixture.mjs';

export const meta = {
  server: true,
  fixture: 'auto',
  chrome: 'the accessibility tree is read through DevTools',
};

export default async function (ctx) {
  const { assert } = ctx;

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: '/Users/test/widgets', title: 'First of them', prompt: 'hello', reply: 'Hello.', at: new Date() },
    {
      cwd: '/Users/test/gadgets',
      title: 'Second of them',
      prompt: 'hi',
      reply: 'Hi.',
      at: new Date(Date.now() - 60_000),
    },
  ]);

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${chats[1].id}"]')`, { what: 'the cards' });
  await ctx.send('Accessibility.enable');

  const tree = async () => {
    const { nodes } = (await ctx.send('Accessibility.getFullAXTree')).result;
    const seen = nodes.filter(node => !node.ignored);
    const of = role => seen.filter(node => node.role?.value === role);
    const said = node => node?.name?.value ?? '';
    const box = of('combobox').find(node => /esc$/.test(said(node)));
    const on = box?.properties?.find(({ name }) => name === 'activedescendant')?.value?.relatedNodes?.[0];

    return {
      dialog: said(of('dialog')[0]),
      list: said(of('listbox')[0]),
      rows: of('option').map(said),
      on: on ? said(seen.find(node => node.backendDOMNodeId === on.backendDOMNodeId)) : '',
      picked: of('option')
        .filter(node => node.properties?.some(({ name, value }) => name === 'selected' && value.value))
        .map(said),
    };
  };

  const down = () =>
    ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))`,
    );

  const out = {};

  for (const [code, name, rows] of /** @type {[string, string, RegExp][]} */ ([
    ['KeyK', 'Find a chat', /First of them.*widgets.*ready/i],
    ['KeyP', 'Projects', /^widgets/],
    ['KeyN', 'New chat: where?', /^widgets/],
    ['KeyL', 'Launcher', /^Projects/],
  ])) {
    await ctx.key(code);

    await ctx.waitFor(`document.querySelector('#pick').open && document.querySelector('#picklist .pkrow')`, {
      what: name,
    });

    const first = await tree();

    assert.deepEqual([first.dialog, first.list], [name, name]);

    assert.ok(
      first.rows.some(row => rows.test(row)),
      `${name}: ${JSON.stringify(first.rows)}`,
    );

    assert.ok(
      !first.rows.some(row => /[✕✎✓]|\bpin$/.test(row)),
      `no button in a row's name: ${JSON.stringify(first.rows)}`,
    );

    assert.deepEqual(first.picked, [first.on]);
    await down();
    const next = await tree();

    assert.equal(next.on, next.rows[first.rows.indexOf(first.on) + 1], 'the next one'); // by place: a count may come late
    assert.deepEqual(next.picked, [next.on]);
    out[name] = next.on;
    await ctx.evaluate(`document.querySelector('#pick').close()`);
  }

  await ctx.key('KeyK');
  await ctx.fill('#pickq', 'zzzzzz');
  assert.deepEqual([(await tree()).on, (await tree()).rows], ['', []], 'nothing found, nothing stood on');
  return out;
}
