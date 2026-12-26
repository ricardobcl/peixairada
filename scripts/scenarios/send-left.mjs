// Send to… for a chat that runs nowhere opens its drawer first, and you may have left the box by the time that is done.
// What this checks, the drawer's answer held back: the box shut and opened for another chat sends that one's words
// meanwhile; the first one failing is said in a note, its words back in the box the next time it is opened for that
// chat; and one that ends well leaves the box alone when it is another chat's by then, the words in it with it.
export const meta = { server: true, fake: true, fixture: 'auto' };
const sid = JSON.stringify;

export default async function (ctx) {
  const [other, plain] = ctx.fixture.chats;
  const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;

  const open = async id => {
    await ctx.evaluate(
      `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(${card(id)}.querySelector('.title'))`,
    );

    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the menu' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(b => b.textContent.startsWith('Send to this chat…')).click()`,
    );

    await ctx.waitFor(`document.querySelector('#handoff').open`, { what: 'the box' });
  };

  const send = async words => {
    await ctx.fill('#hoText', words);

    await ctx.evaluate(
      `document.querySelector('#hoText').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
    );
  };

  const shut = () => ctx.evaluate(`document.querySelector('#handoff').close()`);
  const words = () => ctx.evaluate(`document.querySelector('#hoText').value`);

  const said = (id, text) =>
    ctx.waitFor(`window.peix.session(${sid(id)})?.lastPrompt === ${sid(text)}`, { what: text, timeout: 20_000 });

  await ctx.waitFor(`!!${card(plain.id)} && !!${card(other.id)}`, { what: 'both cards' });

  // the drawer of the plain chat answers when it is let go: refused the first time, as it is from then on
  await ctx.evaluate(`(() => {
    const real = window.fetch;
    let asks = 0;
    window.fetch = async (url, options) => {
      if (!String(url).endsWith('/${plain.id}/terminal') || options?.method !== 'POST') return real(url, options);
      const first = ++asks === 1;
      await new Promise(resolve => (window.letGo = resolve));
      return first
        ? new Response(JSON.stringify({ error: 'claude did not come up' }), { status: 500, headers: { 'content-type': 'application/json' } })
        : real(url, options);
    };
  })()`);

  await open(plain.id);
  await send('to the plain chat');
  await ctx.waitFor(`!!window.letGo`, { what: 'its drawer asked for' });
  await shut();
  await open(other.id);
  ctx.assert.equal(await words(), '', 'the other’s box is its own');
  await send('to the other');
  await said(other.id, 'to the other');
  await ctx.waitFor(`!document.querySelector('#handoff').open`, { what: 'its box shut, sent' });

  await ctx.evaluate(`window.letGo(); window.letGo = null`);

  await ctx.waitFor(
    `/^To “Plain chat”: claude did not come up/.test(document.querySelector('.note.err')?.textContent)`,
    { what: 'the failure, said' },
  );

  await ctx.settle();
  await ctx.shot('note');
  await open(plain.id);
  ctx.assert.equal(await words(), 'to the plain chat', 'its words back');

  ctx.assert.match(await ctx.evaluate(`document.querySelector('#hoSay').textContent`), /not sent/);

  // ---- sent well, the box another chat's by then
  await send('to the plain chat, again');
  await ctx.waitFor(`!!window.letGo`, { what: 'its drawer asked for again' });
  await shut();
  await open(other.id);
  await ctx.fill('#hoText', 'half a senten');
  await ctx.evaluate(`window.letGo()`);
  await said(plain.id, 'to the plain chat, again');
  await ctx.sleep(400);

  ctx.assert.deepEqual(
    [await ctx.evaluate(`document.querySelector('#handoff').open`), await words()],
    [true, 'half a senten'],
    'the box still open, its words in it',
  );
}
