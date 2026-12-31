// The open chat's foot when its last reply asks you something (2026-12-24, chat/foot.js, server/foot.mjs): the question,
// Yes, the longer yes you usually give and Not now, in one row under the drawer. What this checks: the row right under
// the drawer with the screen refitted over it; a press types your word into the claude and leaves the keys there; the
// row stands through the turn, saying what you said, and goes with a reply that asks nothing; the longer yes is the one
// your other chats say; Not now leaves it, the sitting too; a question no yes answers has no row; a draft of yours in the
// prompt is not typed over, and the row says so; asked while one of its agents works, the question stands all the same.
import { appendFileSync } from 'node:fs';
import { agentFiles, replyLines } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto', env: { REGISTRY_POLL_MS: '300' } };

const user = text => ({ role: 'user', text });

export default async function (ctx) {
  const [other, chat] = ctx.fixture.chats;
  const { assert } = ctx;

  const write = (to, lines) => appendFileSync(to.file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);
  const says = (to, text) => write(to, replyLines({ id: to.id, cwd: to.cwd, text, at: new Date() }));

  const you = (to, { text }) =>
    write(to, [
      {
        type: 'user',
        timestamp: new Date().toISOString(),
        uuid: crypto.randomUUID(),
        sessionId: to.id,
        cwd: to.cwd,
        message: { role: 'user', content: text },
      },
    ]);

  const row = `document.querySelector('#waitline')`;
  const words = () => ctx.evaluate(`${row}.hidden ? '' : ${row}.innerText.replace(/\\s+/g, ' ').trim()`);

  const shows = (what, test) =>
    ctx.waitFor(`!${row}.hidden && ${test}.test(${row}.innerText.replace(/\\s+/g, ' '))`, { what, timeout: 8000 });

  const gone = what => ctx.waitFor(`${row}.hidden`, { what, timeout: 8000 });

  // three yeses of yours in another chat, longer than one word
  for (const answer of ['yes and merge', 'do it, and merge', 'yes, and merge']) {
    says(other, 'Nothing left to say.\n\nWant me to approve it?');
    await ctx.sleep(60);
    you(other, user(answer));
    await ctx.sleep(60);
  }

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.settle();
  const before = await ctx.peix('term()');

  assert.equal(await words(), '', 'nothing asked, no row');

  says(chat, 'The review is ready: an approval with one note.\n\nWant me to approve it?');
  await shows('the question', '/^It asks you Want me to approve it\\? Yes Yes, and merge Not now/');
  await ctx.waitFor(`window.peix.term().rows < ${before.rows}`, { what: 'the screen refitted' });
  await ctx.settle();
  await ctx.waitPrompt();

  const at = sel =>
    ctx
      .evaluate(
        `JSON.stringify((box => [Math.round(box.top), Math.round(box.bottom), box.x + box.width / 2, box.y + box.height / 2])(document.querySelector('${sel}').getBoundingClientRect()))`,
      )
      .then(JSON.parse);

  const line = await at('#waitline');

  assert.equal((await at('#groups'))[1], line[0], 'right under the drawer');
  await ctx.shot('1-asks');

  // a press: typed into the claude, the keys still there
  await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
  const [, , left, top] = await at('#waitline [data-foot="yes"]');

  for (const type of ['mousePressed', 'mouseReleased']) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: left, y: top, button: 'left', clickCount: 1 });
  }

  await shows('what you said', '/^You said “yes”/');
  assert.equal((await at('#waitline'))[0], line[0], 'the row stands where it was');
  assert.equal(await ctx.evaluate(`!!document.activeElement.closest('#termBody')`), true, 'the keys are the claude’s');
  await ctx.waitFor(`/You said: yes/.test(window.peix.screen())`, { what: 'the claude’s answer to it' });
  await gone('a reply that asks nothing');

  // the longer one
  says(chat, 'Approved.\n\nShould I approve the other one?');
  await shows('the next question', '/Should I approve the other one/');
  await ctx.evaluate(`document.querySelector('#waitline [data-foot="more"]').click()`);
  await ctx.waitFor(`/You said: yes, and merge/.test(window.peix.screen())`, { what: 'the longer yes, typed' });
  await gone('and its reply');

  // no yes answers it
  says(chat, 'Two ways to do it.\n\nWhich one do you want?');
  await ctx.waitFor(`window.peix.session('${chat.id}').closing.startsWith('Which')`, { what: 'an open question' });
  assert.equal(await words(), '', 'no row for one no yes answers');

  // Not now
  says(chat, 'Done.\n\nWant me to push it?');
  await shows('a third', '/Want me to push it/');
  assert.equal(await ctx.evaluate(`!!document.querySelector('#waitline [data-foot="more"]')`), false, 'another kind');
  await ctx.evaluate(`document.querySelector('#waitline [data-foot="left"]').click()`);
  assert.equal(await words(), '', 'left');

  // asked while an agent of its works: the row, and not your last word as if it were the answer
  await ctx.sleep(30);

  agentFiles({
    dir: ctx.fixture.dir,
    lead: chat,
    agents: [{ id: 'aaaa1111', asked: 'Read the code', steps: ['Reading it'] }],
  });

  await ctx.waitFor(`window.peix.session('${chat.id}').agents === 1`, { what: 'an agent at work' });
  you(chat, user('and the other one?'));
  await ctx.sleep(60);
  says(chat, 'It can go too.\n\nWant me to push both?');
  await shows('the question, its agent at work', '/^It asks you Want me to push both/');
  await ctx.sleep(400); // drawn again, by the agent's own lines
  assert.match(await words(), /^It asks you Want me to push both/);
  assert.equal(await ctx.evaluate(`window.peix.session('${chat.id}').status`), 'working');
  await ctx.shot('2-agent');

  // a draft of yours in the prompt
  await ctx.sleep(30);
  says(chat, 'Still here.\n\nWant me to push it now?');
  await shows('a fourth', '/push it now/');
  await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
  await ctx.send('Input.insertText', { text: 'wait, ' });
  await ctx.sleep(200);
  await ctx.evaluate(`document.querySelector('#waitline [data-foot="yes"]').click()`);
  await shows('why it did not go', '/It asks you Not sent: there’s a draft of yours in it Yes/');
  await ctx.shot('3-draft');

  return { rows: before.rows };
}
