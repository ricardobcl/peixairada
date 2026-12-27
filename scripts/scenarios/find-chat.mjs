// ⌘F in a chat (2026-12-21). What this checks: a chat Claude has left is searched where it stands, from its newest match
// up, a phrase found across a bold, capitals and accents aside, a match shut in a run of tool calls opened and shut
// again; who said it narrows it; a mark down the edge for each; ⌘G steps with the box open and shut, and the word is
// there again, selected. A chat Claude runs in here turns to its transcript while the box is open — a strip says so, and
// says a question —, the drawer as it was, its size and its screen, once esc shuts it, and the keys back in it; a chat
// changed under the box shuts it; and in a browser a second ⌘F is the browser's. The match a fold opens for is in sight in
// WebKit too, which lays out what the fold held later than Chrome does.
import { execFile } from 'node:child_process';
import { appendFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { chatLines, makeFixture, replyLines, toolLines } from '../fixture.mjs';

const execFileP = promisify(execFile);
const HOUR = 3_600_000;
const cwd = realpathSync(tmpdir());

const turns = id => {
  const from = Date.now() - 20 * HOUR;
  const lines = [];

  for (let turn = 0; turn < 30; turn++) {
    lines.push(
      ...chatLines({
        id,
        cwd,
        at: new Date(from + turn * 60_000),
        prompt: turn === 3 ? 'And São Paulo, does the retry reach it?' : `Question ${turn} about the queue`,
        reply:
          turn % 10 === 5
            ? `Turn ${turn}: the payment is tried again, with a **Retry** policy per order.\n\nA second paragraph.`
            : `Turn ${turn}: nothing of note.\n\nMore words here, to fill the column with something to scroll.`,
      }),
    );
  }

  lines.push(
    ...toolLines({
      id,
      cwd,
      name: 'Bash',
      input: { command: 'grep -rn retry src', description: 'Look for the retry' },
      result: 'src/queue.ts:12: retry(order)',
      at: new Date(from + 40 * 60_000),
    }),
    ...replyLines({ id, cwd, text: 'That is all of them.', at: new Date(from + 41 * 60_000) }),
  );

  return lines;
};

export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const [other] = ctx.fixture.chats;

  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Retry declined payments',
      prompt: 'Start',
      reply: 'Started.',
      at: new Date(Date.now() - 21 * HOUR),
      lines: turns,
    },
  ]);

  await ctx.waitFor(`window.peix.session('${chat.id}')`, { what: 'the chat on the board' });
  const out = {};

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const now = [...(CSS.highlights.get('findnow') || [])][0];
          const range = now && document.createRange();
          if (now) { range.setStart(now.startContainer, now.startOffset); range.setEnd(now.endContainer, now.endOffset); }
          const at = range?.getBoundingClientRect();
          const log = document.querySelector('#log').getBoundingClientRect();
          const box = document.querySelector('.fbox');
          return {
            open: !!box, in: box?.closest('.gbody')?.id || null, typed: box?.querySelector('input').value ?? null, count: box?.querySelector('.fnum').textContent ?? null,
            keys: !!box && document.activeElement === box.querySelector('input'), lit: CSS.highlights.get('find')?.size || 0, now: range ? range.toString() : null,
            seen: !!at && at.height > 0 && at.top > log.top && at.bottom < log.bottom, msg: now?.startContainer.parentElement.closest('.msg, .tool')?.className || null,
            ticks: document.querySelectorAll('.fticks i').length, folds: document.querySelectorAll('#log details[open]').length,
            strip: document.querySelector('.fstrip:not([hidden])')?.textContent || null, log: !document.querySelector('#log').hidden,
            drawer: getComputedStyle(document.querySelector('#term')).visibility === 'visible' && !document.querySelector('#term').hidden,
          };
        })())`,
      )
      .then(JSON.parse);

  const press = (key, mods = {}, selector = '.fbox input') =>
    ctx.evaluate(
      `(() => { const kd = new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify(key.length === 1 ? `Key${key.toUpperCase()}` : key)}, bubbles: true, cancelable: true, ...${JSON.stringify(mods)} });
        (document.querySelector(${JSON.stringify(selector)}) || document.body).dispatchEvent(kd); return kd.defaultPrevented; })()`,
    );

  const word = async text => {
    await ctx.fill('.fbox input', text);
    await ctx.sleep(60);
  };

  // ---- a chat Claude has left ----
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg').length > 50`, { what: 'the transcript' });
  await ctx.cmd('KeyF');
  out.opened = await look();
  ctx.assert.equal(out.opened.in, 'gbody', 'the box is over the pane it searches');
  ctx.assert.equal(out.opened.keys, true, 'the keys are in it');
  ctx.assert.equal(out.opened.strip, null, 'no strip: nothing stepped aside');

  await word('retry');
  out.newest = await look();
  ctx.assert.equal(out.newest.count, '1 of 6', 'from the newest: the result, the call, three replies, your question');
  ctx.assert.match(out.newest.msg, /\btool\b/, 'the newest is the tool result');
  ctx.assert.equal(out.newest.folds, 1, 'its run of calls opened');
  ctx.assert.equal(out.newest.seen, true, 'and in sight');
  ctx.assert.ok(out.newest.ticks >= 5, `a mark each, those together one (${out.newest.ticks})`);
  out.shotNewest = await ctx.shot('newest');

  // …and in the app's engine
  const inWebKit = `
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', metaKey: true, bubbles: true, cancelable: true }));
    const box = await until(() => document.querySelector('.fbox input'), 4000, 'the box');
    box.value = 'retry'; box.dispatchEvent(new Event('input', { bubbles: true }));
    const now = await until(() => [...(CSS.highlights.get('findnow') || [])][0], 4000, 'a match');
    await sleep(600);
    const range = document.createRange(); range.setStart(now.startContainer, now.startOffset); range.setEnd(now.endContainer, now.endOffset);
    const at = range.getBoundingClientRect(), log = document.querySelector('#log').getBoundingClientRect();
    return 'match ' + JSON.stringify({ folds: document.querySelectorAll('#log details[open]').length, seen: at.height > 0 && at.top > log.top && at.bottom < log.bottom, top: at.top });`;

  if (process.platform !== 'darwin') ctx.log('no WebKit here: nothing checked in the app’s engine');
  else {
    const told = await execFileP('node', ['scripts/webkit.mjs', '--hash', chat.id, inWebKit], {
      env: { ...process.env, URL: ctx.server.url, KEY: ctx.server.key, PREFS: '{"toured":true}', TIMEOUT: '50' },
    }).catch(error => error); // one that failed carries what it printed

    if (/the page is hidden/.test(told.stdout + told.stderr)) {
      ctx.log('the screen is locked: WebKit runs no frames, nothing checked there');
    } else {
      ctx.assert.match(
        told.stdout,
        /match .*folds\W+1\D.*seen\W+true/,
        `in sight in WebKit: ${told.stdout}${told.stderr}`,
      );
    }
  }

  await press('Enter');
  await press('Enter');
  out.older = await look();
  ctx.assert.equal(out.older.count, '3 of 6', '⏎ steps to an older one');
  ctx.assert.match(out.older.msg, /assistant/);
  ctx.assert.equal(out.older.folds, 0, 'the run of calls shut behind it');
  ctx.assert.equal(out.older.now, 'Retry', 'capitals aside');
  ctx.assert.equal(out.older.seen, true);
  await press('Enter', { shiftKey: true });
  ctx.assert.equal((await look()).count, '2 of 6', '⇧⏎ back to a newer one');
  await ctx.cmd('KeyG');
  ctx.assert.equal((await look()).count, '3 of 6', '⌘G the next');

  await word('with a retry policy');
  ctx.assert.equal((await look()).count, '1 of 3', 'a phrase across a bold');
  await word('sao paulo');
  out.accents = await look();
  ctx.assert.equal(out.accents.now, 'São Paulo', 'accents aside');
  ctx.assert.equal(out.accents.seen, true);

  await word('retry');

  for (const [who, count] of [
    ['you', '1 of 1'],
    ['claude', '1 of 3'],
    ['tools', '1 of 2'],
    ['all', '1 of 6'],
  ]) {
    await ctx.evaluate(`document.querySelector('.fchips [data-who="${who}"]').click()`);
    ctx.assert.equal((await look()).count, count, `who said it: ${who}`);
  }

  await word('nothing like it');
  ctx.assert.equal((await look()).count, 'None');
  await word('retry');

  ctx.assert.equal(await press('f', { metaKey: true }), false, 'a second ⌘F is the browser’s own, in a browser');
  ctx.assert.equal(await press('Escape'), true);
  out.shut = await look();

  ctx.assert.deepEqual(
    [out.shut.open, out.shut.lit, out.shut.ticks, out.shut.folds],
    [false, 0, 0, 0],
    'esc leaves nothing behind',
  );

  await press('g', { metaKey: true }, 'body');
  out.stepped = await look();

  ctx.assert.deepEqual(
    [out.stepped.open, out.stepped.count, out.stepped.keys],
    [true, '1 of 6', false],
    '⌘G with the box shut: open on the last word, the keys left alone',
  );

  await press('Escape', {}, 'body');
  ctx.assert.equal((await look()).open, false, 'esc from outside the box');

  // ---- another chat: the box goes, the word stays ----
  await ctx.cmd('KeyF');
  ctx.assert.equal((await look()).typed, 'retry', 'the last word is there');

  ctx.assert.equal(
    await ctx.evaluate(`(i => i.selectionEnd - i.selectionStart)(document.querySelector('.fbox input'))`),
    5,
    'selected',
  );

  await ctx.openChat(other.id);
  await ctx.waitFor(`!document.querySelector('.fbox')`, { what: 'the box shut with its chat' });

  // ---- a chat Claude runs in here ----
  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.waitFor(`document.querySelector('#term').classList.contains('under')`, { what: 'the drawer in its place' });
  await ctx.settle();
  const grid = () => ctx.evaluate(`JSON.stringify((t => [t.cols, t.rows])(window.peix.term(0)))`);

  const screen = async () => (await ctx.screen()).filter(row => !/elapsed/.test(row)); // the fake's own clock aside
  const before = { grid: await grid(), screen: await screen() };

  await ctx.cmd('KeyF');
  await ctx.sleep(80);
  out.over = await look();
  ctx.assert.deepEqual([out.over.log, out.over.drawer], [true, false], 'the tab turns to the transcript');
  ctx.assert.match(out.over.strip, /The transcript, while you search\. Claude is still here\. Esc goes back to it\./);
  ctx.assert.equal(out.over.count, '1 of 6');
  ctx.assert.equal(out.over.seen, true);
  out.shotOver = await ctx.shot('over-drawer');

  appendFileSync(
    chat.file,
    `${replyLines({ id: chat.id, cwd, text: 'One more retry, written while you search.', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`/of 7/.test(document.querySelector('.fnum').textContent)`, { what: 'a new reply counted' });
  ctx.assert.equal((await look()).count, '2 of 7', 'the one you are on kept');

  await press('Escape');
  await ctx.sleep(80);
  out.back = await look();
  ctx.assert.deepEqual([out.back.open, out.back.log, out.back.drawer], [false, false, true], 'esc: the drawer is back');
  ctx.assert.equal(await ctx.evaluate(`!!document.activeElement.closest('#termBody')`), true, 'the keys in it');

  ctx.assert.deepEqual({ grid: await grid(), screen: await screen() }, before, 'its size and its screen as they were');

  return out;
}
