// What becomes of an answer in the sitting (home/sitting.js): the chat stops asking, or was answered elsewhere, and the
// next question comes up, whichever the board hears first, its screen or its registry. A number pressed twice answers one
// question, the next one being up in the same frame. An answer that did not go leaves the question you write in where it
// is. The drawers are stand-ins, as in sitting.mjs; the registry is each chat's own file, written as Claude Code writes it.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { cards: 'compact' } };

const NAMES = ['Rename the queue', 'Move the invoices', 'Drop the old index', 'Tidy the exports'];

const prompt = command => [
  '─'.repeat(90),
  ' Bash command',
  '',
  '╌'.repeat(90),
  ` ${command}`,
  '╌'.repeat(90),
  '',
  ' Do you want to proceed?',
  ' ❯ 1. Yes',
  '   2. No',
  '',
  ' esc to cancel',
];

/** A question that takes several answers, as Claude Code 2.1.358 draws it. */
const SEVERAL = [
  '─'.repeat(90),
  ' Ask · Regions',
  '',
  ' Which regions?',
  '',
  ' ❯ 1. [✔] Europe',
  '      This is Europe',
  '   2. [ ] Asia',
  '      This is Asia',
  '   3. [ ] Type something else',
  '      Submit',
  '',
  ' ↑/↓ to navigate · space to toggle · esc to cancel',
];

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const now = Date.now();
  const sleepers = NAMES.map(() => spawn('sleep', ['300'], { stdio: 'ignore' }));

  const press = async key => {
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
  };

  try {
    // two whose last reply ends on a question, the second and the third in the line: a Yes, a 1 too, and one that wants words
    makeFixture(ctx.fixture.dir, [
      {
        cwd: ctx.fixture.chats[0].cwd,
        title: 'Rebase the export branch',
        prompt: 'rebase it',
        reply: 'It is rebased.\n\nPush the rebased branch?',
        at: new Date(now - 1_970_000),
      },
      {
        cwd: ctx.fixture.chats[0].cwd,
        title: 'Name the timeouts',
        prompt: 'name them',
        reply: 'Two names fit.\n\nShould it be `slow` or `late`?',
        at: new Date(now - 1_960_000),
      },
    ]);

    const { chats } = makeFixture(
      ctx.fixture.dir,
      NAMES.map((title, index) => ({
        cwd: ctx.fixture.chats[0].cwd,
        title,
        prompt: 'go on',
        reply: 'On it.',
        at: new Date(now - 3_000_000),
        live: {
          pid: sleepers[index].pid,
          status: 'waiting',
          waitingFor: 'permission prompt',
          statusAt: now - 2_000_000 + index * 60_000,
        },
      })),
    );

    /** The chat stops asking, or asks again: its registry says so. */
    const register = (index, status) => {
      const file = join(ctx.fixture.dir, 'sessions', `${sleepers[index].pid}.json`);
      const { waitingFor, ...entry } = JSON.parse(readFileSync(file, 'utf8'));

      writeFileSync(
        file,
        JSON.stringify({
          ...entry,
          status,
          statusUpdatedAt: Date.now(),
          ...(status === 'waiting' && { waitingFor: waitingFor || 'permission prompt' }),
        }),
      );
    };

    /** A chat's stand-in drawer once the sitting has it up: `lines` drawn, a key recorded and answered by `after`'s. */
    const drawn = async (index, lines, after = {}, answers = 2) => {
      await ctx.waitFor(`!!peix.spMini('t${index}')`, { what: `${NAMES[index]}: its drawer read` });

      await run(`((mini, first, after) => { mini.ws.onmessage = null; try { mini.ws.close(); } catch { /* closed already */ }
        const paint = lines => { mini.xt.reset(); mini.xt.write(lines.join('\\r\\n')); };
        mini.ws = { readyState: 1, close() {}, send: data => { const { d } = JSON.parse(data); (window.sent ||= []).push('t${index}:' + d); if (after[d]) paint(after[d]); } };
        paint(first); })(peix.spMini('t${index}'), ${JSON.stringify(lines)}, ${JSON.stringify(after)})`);

      await ctx.waitFor(
        `document.querySelectorAll('#sit .sito, #sit .lgbs:not(.quiet) > .btn').length === ${answers}`,
        {
          what: `${NAMES[index]}: its answers`,
        },
      );
    };

    const inFront = (name, what) =>
      ctx.waitFor(`document.querySelector('#sit .sith .sitw')?.innerText.includes(${JSON.stringify(name)})`, { what });

    const seen = () => ctx.sleep(600); // a question that came up by itself, looked at before it is answered

    await run(
      `window.peixSpDrawer = ${JSON.stringify(Object.fromEntries(chats.map((chat, index) => [chat.id, { id: `t${index}`, exited: null, cols: 100, rows: 30 }])))}`,
    );

    await ctx.key('Digit0');

    await ctx.waitFor(`document.querySelector('#home .sitgo')?.innerText === 'Answer the 6 that ask you'`, {
      what: 'six, on Home',
    });

    await run(`document.querySelector('#home .sitgo').click()`);

    // ---- answered, and the chat goes on before its screen is looked at again: the next question
    await inFront(NAMES[0], 'the longest wait');
    await drawn(0, prompt('mv queue jobs'), { 1: ['Done.'] });

    assert.equal(
      await run(`document.querySelector('#sit .askon pre').textContent`),
      'mv queue jobs',
      'what a yes is to',
    );

    assert.equal(await run(`document.querySelector('#sit .sitq').innerText`), 'Do you want to proceed?');
    await ctx.settle();
    await ctx.shot('command');
    await press('1');
    register(0, 'busy');
    await inFront('Rebase the export branch', 'the next one, its registry first');

    // ---- the number again, at once: no answer to the one that just came up; J moves all the same
    await press('1');
    await ctx.sleep(300);
    assert.match(await run(`document.querySelector('#sit .sitf').innerText`), /Rename the queue: Yes/);
    assert.equal(await run(`document.querySelector('#sit .sitq').innerText`), 'Push the rebased branch?');
    await press('j');
    await inFront('Name the timeouts', 'J moves at once');
    await press('j');
    await inFront(NAMES[1], 'and again');

    // ---- words of yours unsent in its prompt: the number would join them, and goes nowhere
    const kept = prompt('mv invoices old').map(line => line.replace('❯', ' '));

    await drawn(1, [...kept.slice(0, -1), '  Send or clear your message to answer · ctrl+s to stash', '❯ not in prod']);
    await press('1');

    await ctx.waitFor(`/message of yours/.test(document.querySelector('#sit .lgerr')?.innerText)`, {
      what: 'why not',
    });

    assert.deepEqual(await run('window.sent'), ['t0:1'], 'nothing sent into your message');

    // ---- answered elsewhere while it is in front
    register(1, 'busy');
    await inFront('Rebase the export branch', 'the next one, that one answered elsewhere');

    // ---- the last: what you answered, once each, and back where you were
    // …after an answer that fails while you write the next one's: your box keeps its words and the keys, the head says it
    await run(
      `((real, held) => { window.fetch = (url, options) => /\\/say$/.test(String(url)) ? held : real(url, options); })(window.fetch, new Promise(done => { window.failSay = () => done(new Response(JSON.stringify({ error: 'its drawer did not answer' }), { status: 500, headers: { 'content-type': 'application/json' } })); }))`,
    );

    await seen();
    await press('1');
    await inFront('Name the timeouts', 'the next one, the yes on its way');
    await run(`document.querySelector('#sit .lgsay input').focus()`);
    for (const char of 'late, in ') await press(char);
    await run('window.failSay()');

    await ctx.waitFor(
      `/Your answer to Rebase the export branch did not go/.test(document.querySelector('#sit .sith').innerText)`,
      { what: 'the head says it' },
    );

    for (const char of '1 place') await press(char);

    assert.deepEqual(
      await run(`(box => [box.value, box === document.activeElement])(document.querySelector('#sit .lgsay input'))`),
      ['late, in 1 place', true],
      'you go on writing',
    );

    await ctx.settle();
    await ctx.shot('failed');
    await run('document.activeElement.blur()');
    await run(`document.querySelector('#sit').focus()`);
    await press('k');
    await inFront('Rebase the export branch', 'back in the line');
    assert.match(await run(`document.querySelector('#sit .sitone .lgerr').innerText`), /its drawer did not answer/);

    for (const next of ['Name the timeouts', NAMES[2]]) {
      await run(`document.querySelector('#sit [data-sit="left"]').click()`);
      await inFront(next, 'Not now, and on');
    }

    await press('j');
    await inFront(NAMES[3], 'J moves');

    // ---- one that takes several answers: read here, ticked and submitted in the chat, so no number goes to it
    await drawn(3, SEVERAL);
    await ctx.waitFor(`document.querySelector('#sit .sitpre')`, { what: 'its answers to read' });
    await ctx.settle();
    await ctx.shot('several');

    assert.deepEqual(
      await run(
        `[document.querySelector('#sit .sitq').innerText, document.querySelector('#sit .sitpre').innerText, [...document.querySelectorAll('#sit .lgbs > .btn')].map(button => button.innerText)]`,
      ),
      ['Which regions?', '[✔] Europe\n[ ] Asia\n[ ] Type something else', ['Open the chat', 'Not now']],
    );

    await press('3');
    await ctx.sleep(300);
    assert.deepEqual(await run('window.sent'), ['t0:1'], 'nothing ticked');
    register(3, 'busy');
    await inFront(NAMES[2], 'back to the one left');
    await drawn(2, prompt('drop index old'), { 2: ['Done.'] });
    await seen();
    await press('2');
    register(2, 'busy');
    await ctx.waitFor(`/That’s all of them/.test(document.querySelector('#sit').innerText)`, { what: 'the end' });

    assert.deepEqual(
      await run(`[...document.querySelectorAll('#sit .sitend li')].map(row => row.innerText.replace(/^.* · /, ''))`),
      ['Rename the queue Yes', 'Drop the old index No'],
    );

    await ctx.waitFor(`!document.querySelector('#sit').open`, { what: 'shut by itself' });
  } finally {
    for (const child of sleepers) child.kill();
  }
}
