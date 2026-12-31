// Every question in one sitting (2026-12-24): Home says how many ask and opens them, a chat's own question, one a reply
// ends on, a loop's and two PRs Claude has read, the longest wait first. J and K move; a number answers: the select in
// the chat's drawer, a yes typed into the chat, a review posted; Not now leaves one; the two PRs with nothing left to say
// are approved in one press; one GitHub says no to comes back with why. After the last, the board is as it was.
// The asking chat's drawer is a stand-in, as in space-answer.mjs.
import { spawn } from 'node:child_process';
import { deskBoard, prUrl } from '../pr-desk.mjs';
import { makeFixture, toolLines } from '../fixture.mjs';

const desk = deskBoard({ env: { LOOP_SETTLE_MS: '50' }, prefs: { lanesShut: [], cards: 'compact' } });
const [LOOPED, READY, READY2] = ['acme/widgets#81', 'acme/widgets#72', 'acme/bravo#18'];

export const meta = { ...desk.meta, fixture: 'auto', fake: true };

const SELECT = [
  'Which queue should the invoice webhooks go on?',
  '',
  '❯ 1. SQS',
  '  2. Kafka topic',
  '',
  'Enter to select · ↑/↓ to navigate · Esc to cancel',
];

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.innerText.trim() || ''`);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);

  const press = async key => {
    if (/\d/.test(key)) await ctx.sleep(600); // a question that came up by itself is looked at before it is answered
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
  };

  const question = () => text('#sit :is(.sitq, .lgqq)');

  const asks = async (what, words) =>
    ctx.waitFor(
      `(document.querySelector('#sit :is(.sitq, .lgqq)')?.innerText || '').includes(${JSON.stringify(words)})`,
      { what, timeout: 15_000 },
    );

  const sleeper = spawn('sleep', ['300'], { stdio: 'ignore' });
  const now = Date.now();
  const { cwd } = ctx.fixture.chats[0];

  desk.write(prs => delete prs['acme/widgets#61']); // it wants a reply: sitting-prs.mjs

  desk.plan([
    {
      match: `^Review ${prUrl(LOOPED)}`,
      answer: { state: 'post', said: 'One thing held up.' },
      review: {
        commit_id: desk.head(LOOPED),
        event: 'REQUEST_CHANGES',
        body: '',
        comments: [{ path: 'src/pages.js', line: 21, side: 'RIGHT', body: 'A size of `0` gives no page at all.' }],
      },
    },
    ...[READY, READY2].map(key => ({
      match: `^Review ${prUrl(key)}`,
      answer: { state: 'done', said: 'Nothing held up.' },
    })),
  ]);

  try {
    await ctx.server.api('api/loops/rules', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quiet: null }),
    });

    const {
      chats: [dialog, words, which],
    } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Queue for the webhooks',
        prompt: 'pick one',
        reply: 'One question.',
        at: new Date(now - 3_000_000),
        live: { pid: sleeper.pid, startedAt: now - 3_600_000 },
        lines: id =>
          toolLines({
            id,
            cwd,
            name: 'AskUserQuestion',
            at: new Date(now - 2_900_000),
            input: { questions: [{ question: 'Which queue?', options: [{ label: 'SQS' }, { label: 'Kafka topic' }] }] },
          }),
      },
      {
        cwd,
        title: 'Rebase the export branch',
        prompt: 'rebase it',
        reply: `${'It is rebased. '.repeat(120)}\n\nOne conflict was a judgement: both sides renamed the same field, and I kept yours.\n\nPush the rebased branch?`,
        at: new Date(now - 1_200_000),
      },
      {
        cwd,
        title: 'Name the timeouts',
        prompt: 'name them',
        reply: 'Two names fit.\n\nShould it be `slow` or `late`?',
        at: new Date(now - 600_000),
      },
    ]);

    const loop = (
      await ctx.server.post('api/loops', { loop: { do: 'goal', goal: 'pr', args: { url: prUrl(LOOPED) } } })
    ).body.loop.id;

    await ctx.server.api('api/prs/desk?read=open');

    await ctx.waitFor(`document.querySelector('#lpasks .lgar[data-loop="${loop}"]')`, {
      what: 'the loop asks',
      timeout: 20_000,
    });

    for (const key of [READY, READY2]) {
      const { status, body } = await ctx.server.post('api/prs/review', { url: prUrl(key), head: desk.head(key) });

      assert.equal(status, 200, JSON.stringify(body));
    }

    await run(`window.peixSpDrawer = { '${dialog.id}': { id: 'tfake', exited: null, cols: 100, rows: 30 } }`);
    await ctx.key('Digit0');

    await ctx.waitFor(`document.querySelector('#home .sitgo')?.innerText === 'Answer the 6 that ask you'`, {
      what: 'six, on Home',
      timeout: 20_000,
    });

    await ctx.settle();
    await ctx.shot('home');

    // ---- the longest wait: the chat's own question, read off its drawer
    await click('#home .sitgo');
    await ctx.waitFor(`!!peix.spMini('tfake')`, { what: 'its drawer read' });
    await ctx.settle();

    // nothing on its screen yet: said, not an empty box (2026-12-31)
    assert.deepEqual(
      await run(`['.sitpre', '.sitn'].map(sel => document.querySelector('#sit ' + sel)?.textContent ?? null)`),
      [null, 'Reading its screen…'],
    );

    await run(`((mini, select) => { mini.ws.onmessage = null; try { mini.ws.close(); } catch { /* closed already */ } const paint = lines => { mini.xt.reset(); mini.xt.write(lines.join('\\r\\n')); };
      mini.ws = { readyState: 1, close() {}, send: data => { const { d } = JSON.parse(data); (window.sent ||= []).push(d); paint(['Done.']); } };
      paint(select); })(peix.spMini('tfake'), ${JSON.stringify(SELECT)})`);

    await ctx.waitFor(`document.querySelectorAll('#sit .sito').length === 2`, { what: 'its answers' });
    assert.equal(await question(), 'Which queue should the invoice webhooks go on?');
    assert.equal(await run(`document.querySelector('#sit .sitn')`), null, 'not the transcript’s, which is another one');
    assert.match(await text('#sit .sith'), /^6 ask you\s+.*Queue for the webhooks/);
    await ctx.settle();
    await ctx.shot('dialog');

    // J and K go round, and answer nothing
    await press('j');
    await asks('the next', 'Push the rebased branch?');
    await press('k');
    await asks('and back', 'Which queue');
    await ctx.waitFor(`document.querySelectorAll('#sit .sito').length === 2`, { what: 'read again' });
    await press('2');
    await asks('taken, and the next one up', 'Push the rebased branch?');
    assert.deepEqual(await run('window.sent'), ['2'], 'the number, and no more');

    // ---- one a long reply ends on: the reply over it, a yes typed into the chat
    await ctx.waitFor(`/both sides renamed/.test(document.querySelector('#sit .sitsaid')?.innerText)`, {
      what: 'the reply, whole',
    });

    await ctx.settle();
    await ctx.shot('words');
    await press('1');
    await asks('the third, a which', 'slow or late?');

    await ctx.waitFor(`peix.session('${words.id}').lastPrompt === 'yes'`, {
      what: 'your yes in its chat',
      timeout: 20_000,
    });

    assert.deepEqual(
      await run(`[...document.querySelectorAll('#sit .lgbs > .btn')].map(button => button.innerText)`),
      ['Open the chat', 'Not now'],
      'no yes for a which',
    );

    await press('2');

    // ---- a loop's: to the letter, posted
    await asks('the loop’s', 'Post this point and request changes?');
    assert.match(await text('#sit .lgps'), /src\/pages\.js:21[\s\S]*A size of 0 gives no page at all\./);
    await ctx.settle();
    await ctx.shot('loop');
    await press('1');

    // ---- the two with nothing left to say
    await asks('a PR’s', 'Nothing left to say. Approve it?');

    await ctx.waitFor(
      `/widgets#72, bravo#18|bravo#18, widgets#72/.test(document.querySelector('#sit .sitf')?.innerText)`,
      { what: 'both named' },
    );

    await ctx.settle();
    await ctx.shot('ready');
    await click('#sit [data-sit="ready"]');

    await ctx.waitFor(`/That’s all of them/.test(document.querySelector('#sit').innerText)`, {
      what: 'the last',
      timeout: 15_000,
    });

    await ctx.shot('end');
    await ctx.waitFor(`!document.querySelector('#sit').open`, { what: 'back where you were' });
    assert.equal(await run(`!!document.querySelector('#home')`), true);

    assert.deepEqual(
      desk
        .posted()
        .map(one => one.body.event)
        .sort(),
      ['APPROVE', 'APPROVE', 'REQUEST_CHANGES'],
    );

    // Not now holds till it asks something else
    assert.equal(await run(`!!document.querySelector('#home .sitgo')`), false, 'nothing left');
    assert.equal(await run(`peix.session('${which.id}').closing`), 'Should it be `slow` or `late`?');
  } finally {
    sleeper.kill();
  }
}
