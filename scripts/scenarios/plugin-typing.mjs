// A plugin's words typed into a chat's claude, unsent (API 5, `handle.typeInChat`): the board's own typing, so text and
// never keys, and never while claude asks. Against the fake claude in a drawer: while a permission dialog is open nothing
// is typed and the call says why; after it, words with a CR and a ⌃U in them sit whole on the prompt line, and no prompt
// is sent; a chat with no drawer here is refused.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const [one, two] = ctx.fixture.chats;

  await ctx.openChat(two.id);
  await ctx.key('KeyC'); // ⌥⌘C: Claude on it, in a drawer here
  await ctx.waitPrompt();
  await ctx.evaluate(`window.acmeNotes = window.peix.ext.register('acme-notes', {})`);

  const type = (id, text) =>
    ctx.evaluate(
      `window.acmeNotes.typeInChat(${JSON.stringify(id)}, ${JSON.stringify(text)}).then(() => null, error => error.message)`,
    );

  const prompts = () =>
    ctx
      .evaluate(
        `fetch('/api/sessions/${two.id}/messages', { headers: { 'x-peix-key': window.PEIX_KEY } }).then(r => r.json()).then(d => JSON.stringify((d.entries || []).filter(e => e.role === 'user' && e.kind === 'text').map(e => e.text)))`,
      )
      .then(JSON.parse);

  // asking: nothing typed, and why
  await ctx.type('/permission');

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.status === 'needs-input'`, {
    what: 'the chat asking',
  });

  out.asking = await type(two.id, 'deploy acme-dev');
  ctx.assert.match(out.asking || '', /answer it first/, 'refused while it asks');
  ctx.assert.ok(!(await ctx.screen()).some(line => line.includes('deploy acme-dev')), 'and nothing reached the dialog');
  await ctx.type('2'); // its No

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.status !== 'needs-input'`, {
    what: 'the dialog answered',
  });

  // words, unsent: a CR a line break, a ⌃U gone
  const before = (await prompts()).length;

  out.typed = await type(two.id, 'deploy acme-dev\rthen\x15 check it');
  ctx.assert.equal(out.typed, null, 'typed');

  await ctx.waitFor(`(window.peix.screen() || []).join(' ').includes('check it')`, {
    what: 'the words on the prompt line',
  });

  out.screen = (await ctx.screen()).join(' | ');
  ctx.assert.ok(/deploy acme-dev[\s\S]*then check it/.test(out.screen), `every word: ${out.screen}`);
  await ctx.sleep(1500); // sent, it would be a prompt of the chat by now
  ctx.assert.equal((await prompts()).length, before, 'never sent');

  // no drawer here
  out.noDrawer = await type(one.id, 'hello');
  ctx.assert.match(out.noDrawer || '', /no drawer here/, 'a chat with no drawer is refused');
  return out;
}
