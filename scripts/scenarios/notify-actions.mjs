// A notification answered where it shows (2026-10-12; the app's banners, through the page's bridge): Reply… types
// into the chat's Claude in its drawer here — over a socket of its own when the chat is not the one open, which sends
// no size, so the drawer keeps its own — and Done is the card's ✓. The app's half (the categories, the actions, the
// snooze) is the system's to draw; this is the page's: window.peixReply, window.peixYes and window.peixDone. A reply that
// ends on a question a yes answers says so in its alert (2026-12-24), and its Yes is typed for that turn alone. With a
// draft of yours in the prompt a reply is refused, and what you wrote is said back. One that reaches a page still loading
// waits for its chats, and goes.
import { appendFileSync } from 'node:fs';
import { replyLines } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const [one, two] = ctx.fixture.chats;

  await ctx.openChat(two.id);
  await ctx.key('KeyC'); // ⌥⌘C: Claude on it, in a drawer here
  await ctx.waitPrompt();

  const size = () =>
    ctx.server
      .terminals()
      .then(
        ts =>
          ts
            .filter(term => term.sessionId === two.id && term.exited === null)
            .map(term => `${term.cols}x${term.rows}`)[0],
      );

  await ctx.openChat(one.id); // another chat in front: the drawer's chat is not the page's
  await ctx.sleep(400);
  out.sizeBefore = await size(); // with no page on it: on one it goes under the header about a second after its attach

  ctx.assert.equal(
    await ctx.evaluate(`window.peixReply(${JSON.stringify(two.id)}, 'hello from a banner')`),
    true,
    'the reply went',
  );

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.lastPrompt === 'hello from a banner'`, {
    timeout: 10_000,
    what: 'the reply, a prompt of the chat',
  });

  ctx.assert.equal(await size(), out.sizeBefore, "the drawer keeps its size: the reply's socket sent none");
  ctx.assert.equal(await ctx.evaluate(`window.peix.state().current`), one.id, '…and the page stayed where it was');

  // a chat with no drawer here: nothing sent, and said so
  ctx.assert.equal(
    await ctx.evaluate(`window.peixReply(${JSON.stringify(one.id)}, 'nowhere to go')`),
    false,
    'no drawer, no reply',
  );

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.status === 'idle'`, {
    timeout: 10_000,
    what: 'the fake done replying',
  });

  // A banner is for its turn alone (2026-11-27, the external audit's lead 5): one from before the chat moved on — your
  // reply above is a word after it — sends nothing
  const said = () => ctx.evaluate(`document.querySelector('.note')?.textContent || ''`);

  ctx.assert.equal(
    await ctx.evaluate(`window.peixReply(${JSON.stringify(two.id)}, 'a stale banner', '2000-01-01T00:00:00.000Z')`),
    false,
    'a stale banner sends nothing',
  );

  out.stale = await said();
  ctx.assert.match(out.stale, /moved on/);
  // …nor one while the chat asks: a permission dialog takes ⏎ as its Yes
  const tid = (await ctx.server.terminals()).find(term => term.sessionId === two.id && term.exited === null).id;

  const keys = input =>
    ctx.evaluate(`new Promise(res => {
      const ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/terminals/${tid}/ws?key=' + encodeURIComponent(window.PEIX_KEY));
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'in', d: ${JSON.stringify(input)} })); setTimeout(() => { ws.close(); res(true); }, 300); };
    })`); // your own keys, in its drawer

  await keys('/permission\r');

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.status === 'needs-input'`, {
    timeout: 10_000,
    what: 'its permission dialog',
  });

  ctx.assert.equal(
    await ctx.evaluate(`window.peixReply(${JSON.stringify(two.id)}, 'thanks', new Date().toISOString())`),
    false,
    'a reply into a dialog sends nothing',
  );

  out.asking = await said();
  ctx.assert.match(out.asking, /asking you/);
  await ctx.sleep(800);

  ctx.assert.equal(
    await ctx.evaluate(`window.peix.session(${JSON.stringify(two.id)})?.status`),
    'needs-input',
    'the dialog still up: nothing answered it',
  );

  await keys('2'); // you answer it

  // Done: the card's ✓, once Claude is done with the reply
  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.status === 'idle'`, {
    timeout: 10_000,
    what: 'the fake done replying',
  });

  // a draft of yours in its prompt: the reply would go with it, so it is refused, and its words are not lost
  await keys('also rename the ');

  ctx.assert.equal(
    await ctx.evaluate(`window.peixReply(${JSON.stringify(two.id)}, 'go on', new Date().toISOString())`),
    false,
    'a reply over a draft sends nothing',
  );

  out.draft = await said();
  ctx.assert.match(out.draft, /a draft of yours in it\. You wrote: “go on”/);
  await ctx.shot('1-draft');
  await keys('\x15');

  // a page just loaded, its chats not here yet: the reply waits for them
  const early = await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `const early = setInterval(() => {
      if (!window.peixReply) return;
      clearInterval(early);
      window.__had = window.peix?.state().snapshots;
      window.peixReply(${JSON.stringify(two.id)}, 'said to a page still loading').then(went => (window.__went = went));
    }, 1);`,
  });

  await ctx.reload();
  await ctx.waitFor(`window.__went !== undefined`, { timeout: 25_000, what: 'its answer' });
  await ctx.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: early.result.identifier });
  out.early = JSON.parse(await ctx.evaluate(`JSON.stringify([window.__had, window.__went])`));
  ctx.assert.deepEqual(out.early, [0, true], 'before its chats, and sent all the same');

  await ctx.waitFor(
    `(one => one?.lastPrompt === 'said to a page still loading' && one.status === 'idle')(window.peix.session(${JSON.stringify(two.id)}))`,
    { timeout: 10_000, what: 'the early reply, a prompt of the chat' },
  );

  // Yes: the alert of a reply that asks carries it, one that only reports does not
  await ctx.evaluate(`new Promise(res => {
    window.__alerts = [];
    const feed = new EventSource('/events?key=' + window.PEIX_KEY);
    feed.addEventListener('alert', event => window.__alerts.push(JSON.parse(event.data)));
    feed.onopen = () => res(true);
  })`);

  const hears = async text => {
    const had = await ctx.evaluate('window.__alerts.length');
    const lines = replyLines({ id: two.id, cwd: two.cwd, text, at: new Date() });

    appendFileSync(two.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
    await ctx.waitFor(`window.__alerts.length > ${had}`, { timeout: 10_000, what: `the alert of “${text}”` });

    return JSON.parse(await ctx.evaluate(`JSON.stringify(window.__alerts.at(-1))`));
  };

  ctx.assert.equal((await hears('All of it is pushed.')).yes, undefined, 'nothing to say yes to');
  const asks = await hears('The review is ready.\n\nWant me to post it?');

  ctx.assert.equal(asks.yes, true, 'the alert of a question says a yes answers it');

  const yes = at => ctx.evaluate(`window.peixYes(${JSON.stringify(two.id)}, ${JSON.stringify(at)})`);

  ctx.assert.equal(await yes('2000-01-01T00:00:00.000Z'), false, 'an older banner’s yes sends nothing');
  ctx.assert.equal(await yes(asks.ts), true, 'its own goes');

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.lastPrompt === 'yes'`, {
    timeout: 10_000,
    what: 'the yes, a prompt of the chat',
  });

  ctx.assert.equal(await yes(asks.ts), false, 'pressed twice, it goes once');

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.status === 'idle'`, {
    timeout: 10_000,
    what: 'the fake done with it',
  });

  await ctx.evaluate(`window.peixDone(${JSON.stringify(two.id)})`);

  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.done === true`, {
    timeout: 10_000,
    what: 'ticked done from the banner',
  });

  return out;
}
