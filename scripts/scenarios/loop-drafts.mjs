// What you are writing in Loops stays till you save it (2026-12-26): a note saved or forgotten empties no other one's
// box and closes no other's edit; a new note's words are of the loop they were typed on; a loop half written by hand is
// there again after Esc, after another loop's page and after ＋, and gone once cancelled.
import { fileURLToPath } from 'node:url';

export const meta = {
  server: true,
  fixture: 'auto',
  env: { LOOP_BIN: fileURLToPath(new URL('../fakes/fakeloop.mjs', import.meta.url)) },
};

export default async function (ctx) {
  const { assert } = ctx;
  const sel = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => ctx.evaluate(`${sel(selector)}.click()`);
  const type = text => ctx.send('Input.insertText', { text });
  const valueOf = selector => ctx.evaluate(`${sel(selector)}?.value`);
  const NEW = '#lppage [data-f="note:new"]';
  const EDIT = '#lppage .lgnotes li textarea';

  const notes = () =>
    ctx.evaluate(`[...document.querySelectorAll('#lppage .lgnotes li span')].map(el => el.textContent)`);

  const send = (path, method, body) =>
    ctx.server.api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const write = async (selector, text) => {
    await ctx.evaluate(`${sel(selector)}.focus()`);
    await type(text);
  };

  const make = async name =>
    (
      await send('api/loops', 'POST', {
        loop: { do: 'goal', goal: 'errors', name, args: { who: [{ id: 'C0ERR', name, kind: 'channel' }] } },
      })
    ).body.loop.id;

  await send('api/loops/rules', 'PUT', { paused: true });
  const [first, second] = [await make('errors-a'), await make('errors-b')];

  await send(`api/loops/${first}/notes`, 'PUT', {
    notes: [{ text: 'Timeouts are the bank’s.' }, { text: 'An old rule.' }],
  });

  const open = async id => {
    if (await ctx.evaluate(`!!document.querySelector('#lpAll:not([hidden])')`)) await click('#lpAll');
    await ctx.waitFor(`!!${sel(`#lppage .lps[data-id="${id}"] .lpwk`)}`, { what: 'its sentence' });
    await click(`#lppage .lps[data-id="${id}"] .lpwk`);
    await ctx.waitFor(`${sel('#lppage .lgtop')}?.dataset.id === ${JSON.stringify(id)}`, { what: 'its page' });
  };

  await ctx.evaluate('window.peix.loops()');
  await open(first);

  // a new one half written, and another forgotten; then an edit half written, and the new one saved
  await write(NEW, 'The payout job matters most');
  await ctx.evaluate(`document.querySelectorAll('#lppage [data-note-act="drop"]')[1].click()`);
  await ctx.waitFor(`document.querySelectorAll('#lppage .lgnotes li').length === 1`, { what: 'one forgotten' });
  assert.equal(await valueOf(NEW), 'The payout job matters most');

  await click('#lppage [data-note-act="edit"]');
  await ctx.waitFor(`!!${sel(EDIT)}`, { what: 'the edit' });
  await write(EDIT, ' Not the ledger’s.');
  const edited = await valueOf(EDIT);

  await ctx.evaluate(`${sel('#lppage form[data-note="new"]')}.requestSubmit()`);
  await ctx.waitFor(`document.querySelectorAll('#lppage .lgnotes li').length === 2`, { what: 'the new one kept' });
  assert.equal(await valueOf(EDIT), edited, 'the edit is open, as it was');
  assert.equal(await valueOf(NEW), '', 'and the box is ready for the next');
  await ctx.settle();
  await ctx.shot('notes');
  await ctx.evaluate(`${sel(EDIT)}.closest('form').requestSubmit()`);
  await ctx.waitFor(`!${sel(EDIT)}`, { what: 'the edit saved' });
  assert.deepEqual(await notes(), [edited, 'The payout job matters most']);

  // each loop its own
  await write(NEW, 'Only for the first');
  await open(second);
  assert.equal(await valueOf(NEW), '');
  await open(first);
  assert.equal(await valueOf(NEW), 'Only for the first');

  // by hand
  const byHand = async () => {
    await click('#lpNew');
    await ctx.waitFor(`!!${sel('#lppage [data-box="hand"]')}`, { what: 'the box' });
    await click('#lppage [data-box="hand"]');
    await ctx.waitFor(`!!${sel('#lcTold')}`, { what: 'the composer' });
    return valueOf('#lcTold');
  };

  const PROMPT = 'Read the nightly job’s log and say what failed.';

  assert.equal(await byHand(), '');
  await write('#lcTold', PROMPT);

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))`,
  );

  await ctx.waitFor(`!${sel('#lcTold')}`, { what: 'Esc' });
  assert.equal(await byHand(), PROMPT);
  await open(second);
  assert.equal(await byHand(), PROMPT);
  assert.equal(await byHand(), PROMPT, 'after ＋ too');
  await click('#lppage [data-lc="cancel"]');
  assert.equal(await byHand(), '', 'cancelled, it is gone');
  return {};
}
