// While you were out (2026-11-01, round XIX's M3): back after ten minutes away, one line over the fish's lane names the chat
// that asked you meanwhile. What this checks: a short absence says nothing; a long one says nothing when nothing asked,
// whatever landed; a reply that ends on a question is a question, named with it, and one more that asks is a `+1`; a press
// goes to that chat and puts the line away; one on screen is not told of, nor one that asked before you left; and the time
// you left is kept over a reload, the line said once you are back in front of it. The fish is off here: its own line is
// fish-post.mjs.
import { spawn } from 'node:child_process';
import { appendFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { makeFixture, replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: null }),
  });

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  const line = () => ctx.evaluate(`document.querySelector('#sbSwim .lnews')?.textContent ?? null`);
  const away = min => ctx.evaluate(`window.peixFront(false, Date.now() - ${min} * 60000)`);

  const back = async () => {
    await ctx.evaluate(`window.peixFront(true)`);
    await ctx.sleep(600);
  };

  await away(2);
  await back();
  ctx.assert.equal(await line(), null, 'two minutes away: nothing said');
  await away(30);
  await back();
  ctx.assert.equal(await line(), null, 'half an hour with nothing new: nothing said');
  // two replies land while you are out
  const [chatA, chatB] = ctx.fixture.chats;

  await away(30);

  for (const chat of [chatA, chatB]) {
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd: chat.cwd, text: 'Done, have a look.', at: new Date() })
        .map(entry => JSON.stringify(entry))
        .join('\n')}\n`,
    );
  }

  await ctx.waitFor(`window.__posts.filter(m => m.type === 'state').pop().replied.length === 2`, {
    what: 'the two replies',
    timeout: 15000,
  });

  await back();
  ctx.assert.equal(await line(), null, 'two landed and nothing asked: the list marks them, nothing said');

  // …one ends on a question, and one is up in Claude Code: the last to ask is named, the other counted
  const sleep = spawn('sleep', ['60'], { stdio: 'ignore' });

  const land = (chat, text) =>
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd: chat.cwd, text, at: new Date() })
        .map(entry => JSON.stringify(entry))
        .join('\n')}\n`,
    );

  try {
    await away(30);

    makeFixture(ctx.fixture.dir, [
      {
        cwd: realpathSync(tmpdir()),
        title: 'A question',
        prompt: 'go',
        reply: 'one question',
        at: new Date(Date.now() - 60e3),
        live: { pid: sleep.pid, startedAt: Date.now() - 3600e3, status: 'waiting', waitingFor: 'input needed' },
      },
    ]);

    await ctx.waitFor(`document.querySelector('#sbLeft .seg.ask')`, { what: 'the question', timeout: 15000 });
    land(chatA, 'Rebased, and green.\n\nShall I push it to the `retry` branch?');
    await ctx.waitFor(`window.peix.session('${chatA.id}').closing`, { what: 'its question', timeout: 15000 });
    await back();
    const { title } = await ctx.evaluate(`window.peix.session('${chatA.id}')`);

    ctx.assert.equal(await line(), `${title} asks Shall I push it to the retry branch? +1`);

    ctx.assert.equal(
      await ctx.evaluate(`(el => el.dataset.tip ?? el.title)(document.querySelector('#sbSwim .lnews'))`),
      `Open “${title}”. Another chat asked you meanwhile`,
    );

    ctx.assert.match(
      await ctx.evaluate(`document.querySelector('#home .hout').textContent`),
      /1 reply landed · 2 questions/,
      'Home counts both as questions, and neither as a reply besides',
    );

    ctx.assert.ok(
      await ctx.evaluate(`document.querySelector('#sbSwim .lnews').getBoundingClientRect().height > 15`),
      'it covers the lane',
    );

    await ctx.settle();
    await ctx.shot('asks');

    // a press goes there
    await ctx.evaluate(`document.querySelector('#sbSwim .lnews').click()`);
    ctx.assert.equal(await line(), null, 'the line gone');
    await ctx.waitFor(`window.peix.state().current === '${chatA.id}'`, { what: 'the chat that asks' });

    // on screen, it says it itself; the other asked before you left this time
    await away(0);
    land(chatA, 'Pushed.\n\nDo you want the release as well?');

    await ctx.waitFor(`window.peix.session('${chatA.id}').closing?.includes('release')`, {
      what: 'its next question',
      timeout: 15000,
    });

    await ctx.evaluate(`(real => { Date.now = () => real() + 40 * 60000; })(Date.now)`); // forty minutes on
    await back();
    ctx.assert.equal(await line(), null, 'the one on screen: nothing said');

    // the page loaded afresh while you were away, the clock with it
    await away(40 + 30);
    land(chatB, 'Two ways to do it.\n\nWhich one do you want?');

    await ctx.waitFor(`window.peix.session('${chatB.id}').closing`, { what: 'the other’s question', timeout: 15000 });
    ctx.assert.equal(await ctx.evaluate(`!!sessionStorage.getItem('peix.out')`), true, 'the time you left is kept');
    await ctx.reload();
    await ctx.evaluate(`window.peixFront(true)`);
    await ctx.waitFor(`document.querySelector('#sbSwim .lnews')`, { what: 'the line, after a reload' });
    ctx.assert.match(await line(), /asks Which one do you want\?/);
    ctx.assert.equal(await ctx.evaluate(`sessionStorage.getItem('peix.out')`), null, 'and is let go of');
  } finally {
    sleep.kill();
  }

  return 'ok';
}
