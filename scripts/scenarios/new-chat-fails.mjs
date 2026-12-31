// A new chat the server cannot start, asked for with another chat open. What this checks: it is said in a note by the
// header, with the transcript of the open chat as it was, and with its drawer in the column too; with nothing open the
// column says it.
import { MISSING } from '../../server/bins.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const [, plain] = ctx.fixture.chats;

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${plain.id}"]')`, { what: 'the card' });

  await ctx.evaluate(`(() => {
    const real = window.fetch;
    window.fetch = async (url, options) => String(url).endsWith('/api/terminals') && options?.method === 'POST'
      ? new Response(${JSON.stringify(JSON.stringify({ error: MISSING.claude }))}, { status: 503, headers: { 'content-type': 'application/json' } })
      : real(url, options);
  })()`);

  const start = async () => {
    await ctx.key('KeyN');

    await ctx.waitFor(`document.querySelector('#pick').open && document.querySelector('#picklist .pkrow')`, {
      what: 'the picker',
    });

    for (let press = 0; press < 6 && (await ctx.evaluate(`document.querySelector('#pick').open`)); press++) {
      await ctx.evaluate(
        `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
      );

      await ctx.sleep(400);
    }
  };

  const noted = () =>
    ctx.waitFor(
      `/^Could not start a chat.*Claude Code was not found/.test(document.querySelector('.note.err')?.textContent)`,
      { what: 'the note' },
    );

  const words = () => ctx.evaluate(`document.querySelector('#log').textContent`);

  await start();

  await ctx.waitFor(`/Could not start a chat/.test(document.querySelector('#log').textContent)`, {
    what: 'the column saying it',
  });

  await ctx.settle();
  await ctx.shot('column');
  await ctx.openChat(plain.id);
  await start();
  await noted();
  ctx.assert.match(await words(), /It is a fixture\. No PRs here\./, 'its transcript as it was');
  await ctx.shot('note');
  await ctx.evaluate(`document.querySelector('.note').remove()`);

  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await start();
  await noted();
  ctx.assert.ok(await ctx.evaluate(`window.peix.term(0).ws === 1`), 'its drawer still there');
}
