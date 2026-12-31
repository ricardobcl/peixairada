// The board's own Slack cards over the real Claude Code's (2026-12-28; Settings › Slack, `slack.cards`,
// chat/slack-cards.js): each stands on the rows its plugin keeps for it, as high as it needs, goes where they go as the
// chat scrolls and as another folds, and says what it says: of a PR of the chat's own that is merged, how far it is out,
// as a plugin says it (ctx.out). Its chat is fakes/slacklab.mjs'. No Claude Code here, or one
// too old, and it is skipped.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { at, id, labFit, labMeta, linkOf, log, place, plan, PR, short, words } from '../fakes/slacklab.mjs';
import { tsOf } from '../fakes/slackwords.mjs';

const box = realpathSync(tmpDir('peix-cards-'));
const plugin = join(box, 'acme-out');
const [setup, prs] = ['config.json', 'prs.json'].map(name => join(box, name));

mkdirSync(plugin, { mode: 0o755 });
writeFileSync(join(plugin, 'plugin.json'), JSON.stringify({ name: 'acme-out', api: 13, server: 'server.mjs' }));

writeFileSync(
  join(plugin, 'server.mjs'),
  'export const start = ctx => ctx.route(({ body }) => (ctx.out(body.chat, body.said), { body: {} }));',
);

writeFileSync(setup, JSON.stringify({ plugins: [plugin] }));
writeFileSync(prs, JSON.stringify({ 'acme/widgets#412': { state: 'MERGED', title: 'Retry' } }));

export const meta = { ...labMeta, env: { ...labMeta.env, CONFIG_FILE: setup, FAKEGH_PRS: prs } };

export default async function (ctx) {
  if (!labFit()) {
    ctx.log('no Claude Code new enough installed here: nothing checked');
    return { skipped: 'no Claude Code' };
  }

  const { assert } = ctx;

  const put = (path, body) =>
    ctx.server.api(path, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const config = slack => put('api/config', { slack });

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1700,
    height: 1300,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await config({ open: 'side', cards: true });
  await ctx.waitFor(`window.peix?.sessions().some(s => s.id === '${id}')`, { what: 'the lab chat' });
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);

  /** The cards in sight, top down: what each says, and whether it stands on its rows. */
  const cards = () =>
    ctx.evaluate(`[...document.querySelectorAll('.slkc')].filter(el => el.style.visibility === 'visible').map(el => {
      const box = el.getBoundingClientRect();
      return { nr: el.dataset.nr, top: Math.round(box.top), bottom: Math.round(box.bottom), clip: el.style.clipPath,
        words: el.innerText.replace(/\\s+/g, ' ') };
    }).sort((one, other) => one.top - other.top)`);

  const until = (test, what) => ctx.waitFor(test, { what, timeout: 15_000 });

  const shown = text =>
    `[...document.querySelectorAll('.slkc')].some(el => el.style.visibility === 'visible' && el.innerText.includes(${JSON.stringify(text)}))`;

  await until(shown('4 messages'), 'the thread’s card, the page’s own');
  await until(shown('widgets#412 merged'), 'the PR it names, and where it stands');

  await ctx.server.api('api/x/acme-out/out', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat: id, said: [{ url: PR, words: 'merged · not on sandbox' }] }),
  });

  await until(shown('widgets#412 merged · not on sandbox'), 'and how far it is out');
  await until(shown('@you'), 'your name marked');
  await ctx.settle();
  await ctx.sleep(400);
  await ctx.shot('1-laid');
  const first = await cards();

  assert.equal(first.length, 3, 'two threads and a draft');
  for (const [nth, one] of first.entries()) if (nth) assert.ok(one.top >= first[nth - 1].bottom, 'none over another');

  assert.match(
    first[0].words,
    /^#payments 4 messages Open in Slack NH Noor Haddad ?\d\d:\d\d The refund of order 1182/,
  );

  assert.match(first[0].words, /refund 1182\.pdf 155\.6 KB 👀 2/);

  assert.equal(
    await ctx.evaluate(`document.querySelectorAll('.slkct:not([hidden])').length`),
    2,
    'a box in each thread',
  );

  assert.match(first[1].words, /^Draft to #payments, in the thread found it: .* today Send Edit Copy$/);

  const click = async (spot, clickCount = 1) => {
    for (const [type, buttons] of [
      ['mouseMoved', 0],
      ['mousePressed', 1],
      ['mouseReleased', 0],
    ]) {
      await ctx.send('Input.dispatchMouseEvent', {
        ...{ type, x: spot.x, y: spot.y, buttons },
        ...(type === 'mouseMoved' ? { button: 'none' } : { button: 'left', clickCount }),
      });
    }
  };

  /** A press on what `find` gives, by the mouse, or two of a double-click's. */
  const press = async (find, what, twice = false) => {
    let spot = null;

    for (let same = 0; same < 3;) {
      await ctx.sleep(80);

      const now = await ctx.evaluate(`(() => {
        const box = (${find})?.getBoundingClientRect();
        return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
      })()`);

      same = now && spot && now.x === spot.x && now.y === spot.y ? same + 1 : 0;
      spot = now;
      assert.ok(spot, what);
    }

    await click(spot);
    if (!twice) return;
    await ctx.sleep(180); // the card drawn again under the pointer
    await click(spot, 2);
  };

  const card = (nr, rest = '') => `document.querySelector('.slkc[data-nr="${nr}"] ${rest}')`;
  const [thread, draft, long] = first.map(one => one.nr);
  const nowOf = async nr => (await cards()).find(one => one.nr === nr);
  const keysAt = () => ctx.evaluate(`document.activeElement.className`);

  // unfolded, it has the rows it needs, and what is under it goes down; the keys are Claude's all along
  await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
  await press(card(long, '[data-do="whole"]'), 'the fold');
  await until(`${card(long)}.innerText.includes('Step 4 of the rollout')`, 'the thread whole');

  await ctx.waitFor(
    `${card(long)}.style.clipPath === 'inset(-24px)' || ${card(long)}.style.clipPath.startsWith('inset(-24px')`,
  );

  await ctx.sleep(600);
  await ctx.shot('2-whole');
  assert.match(await keysAt(), /xterm-helper-textarea/, 'the keys, with Claude still');
  const whole = await nowOf(long);

  assert.ok(whole.bottom - whole.top > first[2].bottom - first[2].top, 'higher');

  // the wheel over a card scrolls the chat, and the cards go with their rows
  const { x, y } = await ctx.evaluate(
    `(() => { const b = ${card(long)}.getBoundingClientRect(); return { x: b.x + 200, y: b.y + 40 }; })()`,
  );

  for (let turn = 0; turn < 3; turn++) {
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -120 });
    await ctx.sleep(120);
  }

  await ctx.sleep(500);
  await ctx.shot('3-scrolled');
  const scrolled = await cards();

  assert.notEqual(scrolled.find(one => one.nr === long)?.top, whole.top, 'it went with its rows');
  // under ⌘F's transcript, and the header
  await ctx.cmd('KeyF');
  await ctx.sleep(500);
  await ctx.shot('4-find');

  const escape = async () => {
    for (const type of ['keyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
  };

  await escape();
  await ctx.sleep(300);

  for (let turn = 0; turn < 12; turn++) {
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 120 });
    await ctx.sleep(40);
  }

  await ctx.sleep(500);
  await press(card(long, '[data-do="short"]'), 'Fold');
  await until(`!${card(long)}.innerText.includes('Step 4 of the rollout')`, 'the thread folded again');
  await until(`${card(long)}.getBoundingClientRect().height < ${whole.bottom - whole.top}`, 'its rows let go');
  await ctx.sleep(400);
  await ctx.evaluate(`window.__opened = []; window.open = url => (window.__opened.push(url), null); 0`);

  // a message's own three, and the thread's
  const last = `[...${card(thread)}.querySelectorAll('.slkcm')].at(-1)`;

  await press(`${last}.querySelector('[data-do="give"]')`, 'Give to Claude');
  await ctx.waitFor(`document.querySelector('#give').open`, { what: 'the board’s sheet' });

  assert.match(
    await ctx.evaluate(`document.querySelector('#giveText').value`),
    /^Noor Haddad, #payments, \d\d:\d\d in Slack:\n> ok, the customer asks again today\nhttps:/,
  );

  await ctx.evaluate(`document.querySelector('#give').close()`);
  await press(`${last}.querySelector('[data-do="at"]')`, 'Open');
  await press(card(thread, '[data-do="open"]'), 'Open in Slack');
  await press(card(thread, '.slkcx a'), 'the PR it names');
  await ctx.sleep(400);

  assert.deepEqual(await ctx.evaluate(`window.__opened`), [
    `${linkOf(tsOf(short[3].at))}?thread_ts=${tsOf(short[0].at)}&cid=${place.id}`,
    linkOf(tsOf(short[0].at)),
    PR,
  ]);

  await ctx.shot('5-opened');

  // Send is two presses, and what went is Claude Code's line again
  const sends = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length : 0);

  await press(card(draft, '[data-do="sure"]'), 'Send, by a double-click', true);

  await until(
    `${card(draft)}.innerText.includes('Send to #payments now')`,
    'the second press asked for, by where it goes',
  );

  await ctx.sleep(300);
  await ctx.shot('6-sure');
  assert.equal(sends(), 0, 'a double-click sends nothing');
  await press(card(draft, '[data-do="unsure"]'), 'Not yet');
  await until(card(draft, '[data-do="sure"]'), 'taken back');
  assert.equal(sends(), 0);

  // Edit: a text box in the words' place, which takes the keys and as many rows as it needs, whatever Claude Code
  // thinks of a terminal that has none
  const type = text => ctx.send('Input.insertText', { text });
  const draftHigh = async () => (at => at.bottom - at.top)(await nowOf(draft));
  const before = await draftHigh();

  await press(card(long, '[data-do="whole"]'), 'the fold');
  await until(`${card(long)}.innerText.includes('Step 4 of the rollout')`, 'the thread whole');
  await press(card(draft, '[data-do="edit"]'), 'Edit');
  await ctx.waitFor(`document.activeElement.matches('.slkct')`, { what: 'the keys, in the words' });
  await ctx.evaluate(`document.activeElement.setSelectionRange(1e4, 1e4)`);
  await type('\n\nI will say here once the customer has it');
  await ctx.waitFor(`${card(draft)}.getBoundingClientRect().height > ${before}`, { what: 'a higher card' });
  await until(`(at => at.clipPath === 'inset(-24px)')(${card(draft)}.style)`, 'its rows kept for it');
  await ctx.sleep(500);
  await ctx.shot('7-edit');
  const [over, edited, under] = await cards();

  assert.match(over.clip, /^inset\(\d+px -24px -24px\)$/, 'the one over it is cut at the top alone, where the chat is');
  assert.ok(over.bottom <= edited.top);

  assert.ok(under.top >= edited.bottom, 'what is under it went down');
  assert.match(await ctx.evaluate(`${card(draft)}.innerText`), /Put Claude’s back/);
  await escape();
  assert.match(await keysAt(), /xterm-helper-textarea/, 'Esc gives the keys back to Claude');
  await ctx.type('typed for Claude');
  assert.doesNotMatch(await ctx.evaluate(`${card(draft, 'textarea')}.value`), /typed for Claude/);

  const sentWords = `${words}\n\nI will say here once the customer has it`;

  // refused, then sent as edited, once
  writeFileSync(
    plan,
    JSON.stringify([{ match: 'slack_send_message', answer: { sent: false, trouble: 'no connector here' } }]),
  );

  const send = async () => {
    await press(card(draft, '[data-do="sure"]'), 'Send');
    await until(card(draft, '[data-do="send"]'), 'the second press');
    await ctx.sleep(600); // read first
    await press(card(draft, '[data-do="send"]'), 'Send it now');
  };

  await send();
  await until(`${card(draft)}.innerText.includes('no connector here')`, 'why it was not sent');
  await ctx.sleep(300);
  await ctx.shot('8-refused');
  assert.equal(sends(), 1);

  /** The next send goes, with these words in the thread, and is there at `link`. */
  const plays = (message, link) =>
    writeFileSync(
      plan,
      JSON.stringify([
        {
          match: 'slack_send_message',
          answer: { sent: true },
          ms: 1500,
          calls: [
            {
              name: 'mcp__claude_ai_Slack__slack_send_message',
              input: { channel_id: place.id, message, thread_ts: tsOf(short[0].at) },
              result: JSON.stringify({ message_link: link }),
            },
          ],
        },
      ]),
    );

  plays(sentWords, linkOf(tsOf(at(40))));

  await send();
  await until(`${card(draft)}.innerText.includes('on its way to #payments')`, 'that it goes');
  await ctx.sleep(300);
  await ctx.shot('9-going');
  await until(`window.peix.screen(0).some(row => row.includes('✓ Sent to #payments'))`, 'that it went');
  await until(`window.peix.screen(0).some(row => row.includes('with your changes'))`, 'and not as it was written');
  await until(`${card(draft)}.style.visibility === 'hidden'`, 'its card gone');
  await ctx.shot('10-sent');
  assert.equal(sends(), 2);

  // an answer of your own in the thread: two presses, to that thread; the keys stay in its box whatever the board draws
  const answer = 'on it: the provider is on the phone';
  const box = card(thread, 'textarea');

  await press(box, 'the box');
  await ctx.waitFor(`document.activeElement === ${box}`, { what: 'the keys, in the box' });
  await type('on it: ');
  await until(card(thread, '[data-do="sure"]'), 'Send, once something is written');
  await config({ open: 'side', cards: true, watch: false });
  await put(`api/sessions/${id}/title`, { title: 'Refunds' });
  await until(`document.querySelector('#shead').innerText.includes('Refunds')`, 'the board drawn again');
  await type('the provider is on the phone');
  assert.equal(await ctx.evaluate(`${box}.value`), answer, 'typed on');
  await ctx.sleep(400);
  await ctx.shot('11-answer');

  plays(answer, linkOf(tsOf(at(41))));
  await press(card(thread, '[data-do="sure"]'), 'Send, by a double-click', true);
  await until(`${card(thread)}.innerText.includes('Send to #payments now')`, 'where it goes');
  await ctx.sleep(600);
  assert.equal(sends(), 2, 'nor here');
  await press(card(thread, '[data-do="send"]'), 'Send it now');
  await until(`${card(thread)}.innerText.includes('on its way to #payments')`, 'that it goes');
  await until(`${card(thread)}.innerText.includes('✓ Sent')`, 'that it went');
  assert.equal(await ctx.evaluate(`${box}.value`), '', 'its words gone from the box');
  assert.equal(sends(), 3);
  await ctx.sleep(400);
  await ctx.shot('12-answered');

  // words not sent are there after a reload
  await press(box, 'the box');
  await type('and one more');
  await ctx.reload();
  await ctx.openChat(id);
  await until(shown('4 messages'), 'the thread’s card, after a reload');

  await until(
    `[...document.querySelectorAll('.slkct')].some(area => area.value === 'and one more')`,
    'the words not sent',
  );

  // the server started again: the cards back
  await ctx.server.restart();
  await until(shown('4 messages'), 'the thread’s card, after a restart');

  // in the dark
  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });

  await until(
    `(({ rows, buffer: { active } }) => Array.from({ length: rows }, (_, row) => active.getLine(active.viewportY + row).getCell(2))
      .filter(cell => cell.isBgRGB()).map(cell => (cell.getBgColor() & 0xf8f8f8).toString(16)).filter(ground => ['202018', 'e8e0d8'].includes(ground))
      .every((ground, _, all) => all.length > 9 && ground === '202018'))(window.peix.xt(0))`,
    'their rows on its ground',
  );

  await ctx.sleep(600);
  await ctx.shot('1-laid-dark');

  // the switch off: Claude Code's own
  await config({ open: 'side', cards: false });
  await until(`!document.querySelector('.slkc')`, 'no card of the page’s');
  await until(`window.peix.screen(0).some(row => row.includes('4 messages'))`, 'the plugin’s own');
  return { ok: true };
}
