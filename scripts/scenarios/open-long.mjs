// A long chat opened (2026-12-25, transcript/open.mjs). What this checks: its end is drawn first and stands at its foot,
// what the board keeps of the rest comes in over it with nothing in sight moved and nothing said twice, a line on top says
// the chat began earlier and brings what came before at a press, until its beginning is there, a chat left
// meanwhile takes none of it, ⌘F counts the whole chat once it is read, asked before that or after, and a reply to a word
// further up says how long it took once that is known. Of two matches of ⇧⌘F opened one after the other, each up in a long
// chat, the second is the one you land on.
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chatLines, makeFixture, replyLines, toolLines } from '../fixture.mjs';

const HOUR = 3_600_000;
const TURNS = 3000;
const cwd = realpathSync(tmpdir());

const turns = (id, many = TURNS) =>
  Array.from({ length: many }, (_, turn) =>
    chatLines({
      id,
      cwd,
      at: new Date(Date.now() - 40 * HOUR + turn * 30_000),
      prompt: `Question ${turn}${turn % 1000 === 10 ? ' about the penguin' : ''}`,
      reply: `Reply ${turn}. ${'wide '.repeat(700)}`,
    }),
  ).flat();

/** Two hours of calls to one word of yours, a word of Claude's before each. */
const longTurn = id => {
  const at = minute => new Date(Date.now() - 3 * HOUR + minute * 60_000);

  return [
    chatLines({ id, cwd, at: at(1), prompt: 'Now the big one', reply: '' })[0], // a minute before its reply
    ...Array.from({ length: 240 }, (_, call) => {
      const [said] = replyLines({ id, cwd, text: `At run ${call}.`, at: at(call / 2) });

      return [
        { ...said, message: { ...said.message, stop_reason: 'tool_use' } },
        ...toolLines({
          id,
          cwd,
          name: 'Bash',
          input: { command: 'npm test', description: `Run ${call}` },
          result: 'wide '.repeat(5000),
          at: at(call / 2),
        }),
      ];
    }).flat(),
    ...replyLines({ id, cwd, text: 'All of it done.', at: at(121) }),
  ];
};

/** The rest of a chat kept from the page until it is let come: what is done before it is in, done before it is in. */
const HOLDS = `(() => {
  const real = window.fetch;
  const held = new Map();

  window.__hold = id => held.set(id, Promise.withResolvers());
  window.__let = id => held.get(id).resolve();

  window.fetch = async (...args) => {
    await held.get(/sessions\\/([^/]+)\\/entries/.exec(String(args[0]))?.[1])?.promise;
    return real(...args);
  };
})()`;

export const meta = { server: true, fixture: 'auto', env: { OPEN_BYTES: '200000' } };

export default async function (ctx) {
  const at = new Date(Date.now() - 41 * HOUR);

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'A long one', prompt: 'Start', reply: 'Started.', at, lines: turns },
    { cwd, title: 'A second long one', prompt: 'Start', reply: 'Started.', at, lines: turns },
    { cwd, title: 'A third long one', prompt: 'Start', reply: 'Started.', at, lines: turns },
    { cwd, title: 'A long turn', prompt: 'Start', reply: 'Started.', at, lines: longTurn },
    ...['One', 'Another'].map(title => ({
      cwd,
      title,
      prompt: 'Start',
      reply: 'Started.',
      at,
      lines: id => turns(id, 1200),
    })),
    { cwd, title: 'A short one', prompt: 'Hello', reply: 'Hello yourself.' },
  ]);

  const [long, other, third, turn, one, another, short] = chats;
  const out = {};

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const log = document.querySelector('#log');
          const said = [...log.querySelectorAll('.msg')].map(el => el.textContent.match(/(Question|Reply) \\d+/)?.[0]).filter(Boolean);
          return { n: said.length, twice: said.length - new Set(said).size, first: said[0], last: said.at(-1),
            foot: Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) };
        })())`,
      )
      .then(JSON.parse);

  // every state of the log, as each frame drew it
  const watch = `window.__seen = []; (() => {
    const log = document.querySelector('#log');
    const step = () => {
      const last = [...log.querySelectorAll('.msg')].at(-1);
      const seen = { n: log.querySelectorAll('.msg').length, top: last ? Math.round(last.getBoundingClientRect().bottom) : null, sid: log.dataset.sid };
      if (JSON.stringify(seen) !== JSON.stringify(window.__seen.at(-1))) window.__seen.push(seen);
      window.__raf = requestAnimationFrame(step);
    };
    step();
  })()`;

  await ctx.waitFor(`window.peix.session('${short.id}')`, { what: 'the chats on the board' });
  await ctx.openChat(short.id);
  await ctx.evaluate(watch);
  await ctx.openChat(long.id);

  await ctx.waitFor(`document.querySelectorAll('#log .msg').length === 800`, {
    what: 'the rest of what the board keeps',
  });

  await ctx.settle();
  out.long = await look();
  out.seen = (await ctx.evaluate('window.__seen')).filter(one => one.sid === long.id && one.n);
  ctx.assert.equal(out.long.twice, 0, 'nothing said twice');
  ctx.assert.deepEqual([out.long.first, out.long.last], [`Question ${TURNS - 400}`, `Reply ${TURNS - 1}`]);
  ctx.assert.ok(out.long.foot < 2, `at its foot (${out.long.foot})`);
  ctx.assert.ok(out.seen[0].n < 200, `its end first (${out.seen[0].n})`);
  const [{ n: alone }] = out.seen;
  const stood = out.seen.findLast(one => one.n === alone).top; // where the open left it

  ctx.assert.ok(
    out.seen.every(one => one.n === alone || Math.abs(one.top - stood) <= 1), // its fade may have a pixel to go
    `its last words stood still as the rest came in (${JSON.stringify(out.seen)})`,
  );

  // its top is not the chat's beginning: a line says so, and brings what came before, what you read staying where it is
  const top = `document.querySelector('#log > :first-child')`;
  const FIRST = 'This chat began earlier · Show what came before';

  const atTop = question =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const read = [...document.querySelectorAll('#log .msg.user')].find(el => el.querySelector('.text').textContent.trim() === '${question}');
          return { line: ${top}.matches('.logtop') && ${top}.textContent, n: document.querySelectorAll('#log .msg').length, y: Math.round(read.getBoundingClientRect().top) };
        })())`,
      )
      .then(JSON.parse);

  await ctx.evaluate(`document.querySelector('#log').scrollTo({ top: 0, behavior: 'auto' })`);
  const oldest = `Question ${TURNS - 400}`;
  const before = await atTop(oldest);

  ctx.assert.equal(before.line, FIRST);
  await ctx.shot('top');

  await ctx.evaluate(
    `window.fetchWas = window.fetch; window.fetch = (url, ...rest) => /\\/entries\\?/.test(url) ? Promise.reject(new Error('no answer')) : window.fetchWas(url, ...rest); ${top}.click()`,
  );

  await ctx.waitFor(`${top}.textContent === 'What came before did not load · Try again'`, { what: 'that it failed' });
  await ctx.evaluate(`window.fetch = window.fetchWas; ${top}.click()`);

  await ctx.waitFor(`document.querySelectorAll('#log .msg').length === 1400 && ${top}.textContent === '${FIRST}'`, {
    what: 'what came before',
  });

  ctx.assert.deepEqual(await atTop(oldest), { ...before, n: 1400 }, 'what was in sight stayed');
  out.more = await look();
  ctx.assert.deepEqual([out.more.twice, out.more.first], [0, `Question ${TURNS - 700}`]);

  // the count is the whole chat's
  await ctx.cmd('KeyF');
  await ctx.fill('.fbox input', 'penguin');
  await ctx.waitFor(`document.querySelector('.fnum').textContent === '1 of 3'`, { what: 'the whole chat counted' });

  await ctx.evaluate(
    `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`,
  );

  // asked while its end alone is here: no None, and the count by itself once the rest is in
  await ctx.evaluate(HOLDS);
  await ctx.evaluate(`window.__hold('${third.id}')`);
  await ctx.evaluate(`location.hash = '${third.id}'`);
  await ctx.waitFor(`document.querySelector('#log').dataset.sid === '${third.id}'`, { what: 'the end of the third' });
  await ctx.cmd('KeyF');
  await ctx.fill('.fbox input', 'penguin');
  await ctx.sleep(400);
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('.fnum').textContent`), '…', 'not None while it is read');
  await ctx.evaluate(`window.__let('${third.id}')`);

  await ctx.waitFor(`document.querySelector('.fnum').textContent === '1 of 3'`, {
    what: 'the whole of the third counted',
  });

  await ctx.evaluate(
    `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`,
  );

  // a second one, left before its rest is in: the short one keeps its own words
  await ctx.evaluate(`location.hash = '${other.id}'`);
  await ctx.waitFor(`document.querySelector('#log').dataset.sid === '${other.id}'`, { what: 'the second long one' });
  await ctx.openChat(short.id);
  await ctx.sleep(600);
  out.short = await ctx.evaluate(`document.querySelectorAll('#log .msg').length`);
  ctx.assert.equal(out.short, 2, 'none of the long one’s');
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.logtop')`), false, 'nothing before a short one');

  // …and opened again it is whole
  await ctx.openChat(other.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length === 800`, { what: 'the second one whole' });
  out.other = await look();
  ctx.assert.deepEqual([out.other.twice, out.other.last], [0, `Reply ${TURNS - 1}`]);
  out.shot = await ctx.shot('long');

  // a turn that began further up than its end reaches: no time under its reply that is not the turn's
  await ctx.evaluate(`window.__worked = []; window.__top = false; (() => {
    const step = () => {
      const foot = document.querySelector('#log[data-sid="${turn.id}"] > .msg:last-of-type .turnfoot')?.textContent;
      window.__top ||= !!document.querySelector('#log[data-sid="${turn.id}"] > .logtop');
      if (foot && foot !== window.__worked.at(-1)) window.__worked.push(foot);
      requestAnimationFrame(step);
    };
    step();
  })()`);

  await ctx.openChat(turn.id);

  await ctx.waitFor(`document.querySelectorAll('#log > .msg:last-of-type .worked').length === 1`, {
    what: 'how long it took',
  });

  await ctx.settle();
  out.worked = await ctx.evaluate(`window.__worked`);
  ctx.assert.deepEqual(out.worked.at(-1), 'copyworked for 2h 01m', 'counted from your word');
  ctx.assert.ok(out.worked.length === 1 || out.worked[0] === 'copy', `nothing false before (${out.worked})`);

  // …and it is one turn all the way up: Claude is named at its head alone, none of its words the first of another
  await ctx.waitFor(`document.querySelector('#log > .msg.assistant .text').textContent.trim() === 'Started.'`, {
    what: 'the whole of it drawn',
  });

  out.heads = await ctx.evaluate(
    `[...document.querySelectorAll('#log > .msg.assistant:not(.cont)')].map(el => el.querySelector('.text').textContent.trim())`,
  );

  ctx.assert.deepEqual(out.heads, ['Started.', 'At run 0.'], 'who spoke, said once a turn');
  ctx.assert.equal(await ctx.evaluate(`window.__top`), false, 'a chat the page has whole never says it began earlier');
  await ctx.shot('turn');

  // two matches up in long chats, the second pressed before the first chat was in: its message is the one lit
  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true, cancelable: true, metaKey: true, shiftKey: true }))`,
  );

  await ctx.fill('#everybox input', 'penguin');
  const hitIn = chat => `document.querySelectorAll('#saidl .evhit[data-chat="${chat.id}"]')[1]`; // the older of its two

  await ctx.waitFor(`${hitIn(one)} && ${hitIn(another)}`, { what: 'the matches in both', timeout: 30_000 });
  for (const chat of [one, another]) await ctx.evaluate(`window.__hold('${chat.id}')`);

  for (const chat of [one, another]) {
    await ctx.evaluate(`${hitIn(chat)}.click()`);
    await ctx.waitFor(`document.querySelector('#log').dataset.sid === '${chat.id}'`, { what: 'the end of it' });
    await ctx.sleep(400); // its whole told, its rest asked for
  }

  for (const chat of [one, another]) {
    await ctx.evaluate(`window.__let('${chat.id}')`);
    await ctx.sleep(400);
  }

  const lit = `[...(CSS.highlights.get('findnow') || [])][0]?.startContainer.parentElement.closest('.msg').textContent`;

  await ctx.waitFor(`/Question 10 about the penguin/.test(${lit})`, { what: 'the second match lit' });

  // pressed until nothing is left before it, the line is gone
  while (await ctx.evaluate(`!!document.querySelector('#log > .logtop')`)) {
    const has = await ctx.evaluate(`document.querySelectorAll('#log .msg').length`);

    await ctx.evaluate(`document.querySelector('#log > .logtop').click()`);
    await ctx.waitFor(`document.querySelectorAll('#log .msg').length > ${has}`, { what: 'more of it' });
    await ctx.waitFor(`document.querySelector('#log > .logtop')?.ariaBusy !== 'true'`, { what: 'all of that part' });
  }

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#log .msg .text').textContent.trim()`), 'Start');
  return out;
}
