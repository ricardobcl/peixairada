// Haiku's second opinion (2026-12-14), on the made-up board of scripts/pr-board.mjs, whose emails chat names two PRs
// the ledger chat opened — billing-web#57 and billing-api#103 — and does nothing to either: two hollow squares. The
// reader is the fake one. What this checks: Settings has a PRs pane beside Jira, its one switch off at first, and
// nothing is asked while it is; switched on, the reader is asked once of each, and its answers land: the PR it says
// the chat works on becomes a solid square, among the chat's own in the properties, its card saying so and by whom,
// with an Undo; the one it calls a reference stays hollow, its card saying that; the home of neither moves; Undo
// gives the hollow square back, Redo the reader's reading; and the launcher has the switch.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { waitFor } from '../../lib/testserver.mjs';
import { prBoard } from '../pr-board.mjs';

const board = prBoard();

export const meta = board.meta;

export default async function (ctx) {
  const { ledger, emails } = board;
  const { env } = ctx.server;
  const out = {};
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const card = `#slist > .card[data-id="${emails.id}"]`;
  const sq = number => `${card} .tmx .mxs[data-url$="/pull/${number}"]`;

  const asked = () =>
    existsSync(env.FAKEREADER_LOG) ? readFileSync(env.FAKEREADER_LOG, 'utf8').trim().split('\n') : [];

  writeFileSync(
    env.FAKEREADER_FILE,
    JSON.stringify({
      reads: {
        'The pull request: billing-web#57': { verdict: 'works', why: 'the email reads its balance' },
        'The pull request: billing-api#103': { verdict: 'reference', why: 'cited as an example' },
      },
    }),
  );

  const look = () =>
    json(
      `Object.fromEntries([57, 103].map(n => [n, (s => ({ far: s.classList.contains('far'), tie: window.peix.session('${emails.id}').prs.find(pr => pr.number === n).tie, home: window.peix.session('${emails.id}').prs.find(pr => pr.number === n).home }))(document.querySelector(${JSON.stringify(`${card} .tmx .mxs`)}.replace('.mxs', '.mxs[data-url$="/pull/' + n + '"]')))]))`,
    );

  await ctx.waitFor(`document.querySelectorAll(${JSON.stringify(`${card} .tmx .mxs.far`)}).length === 2`, {
    timeout: 30_000,
    what: 'the two PRs the emails chat only names, hollow',
  });

  out.before = await look();

  ctx.assert.deepEqual(
    out.before,
    { 57: { far: true, tie: 'named', home: false }, 103: { far: true, tie: 'named', home: false } },
    'named, by the rules',
  );

  // ---- Settings › PRs: after Jira and Slack, its switch off
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });

  out.tabs = await json(`[...document.querySelectorAll('#settings .stabs button')].map(b => b.textContent)`);
  ctx.assert.equal(out.tabs[out.tabs.indexOf('Slack') + 1], 'PRs', `a PRs pane after Slack: ${out.tabs}`);
  await run(`document.querySelector('#settings .stabs [data-tab="prs"]').click()`);

  out.pane = await json(
    `({ shown: [...document.querySelectorAll('#settings .spane')].filter(p => !p.hidden).map(p => p.dataset.tab), on: document.querySelector('#prOpinionOn').checked, says: document.querySelector('#spPrs label[for="prOpinionOn"] small').textContent })`,
  );

  ctx.assert.deepEqual([out.pane.shown, out.pane.on], [['prs'], false], 'its pane, the switch off at first');

  ctx.assert.match(
    out.pane.says,
    /reads the message that names .* PR, the reply, both chats’ titles and the PR’s title, author and branch/,
    'it says what would be read',
  );

  await ctx.sleep(1500);
  ctx.assert.deepEqual(asked(), [], 'nothing asked while it is off');
  await ctx.shot('settings');

  // ---- switched on: asked once of each, the answers landing
  await run(`document.querySelector('#prOpinionOn').click()`);

  await waitFor(async () => (await ctx.server.api('api/config')).body.prs?.opinion === true, {
    what: 'the setup saying so',
  });

  await run(`document.querySelector('#settings').close()`);

  await ctx.waitFor(
    `!!window.peix.session('${emails.id}').prs.find(pr => pr.number === 57).opinion && !!window.peix.session('${emails.id}').prs.find(pr => pr.number === 103).opinion`,
    { timeout: 30_000, what: 'both opinions' },
  );

  await ctx.settle();
  out.after = await look();

  ctx.assert.deepEqual(
    out.after,
    { 57: { far: false, tie: 'works', home: false }, 103: { far: true, tie: 'named', home: false } },
    'the one it works on a solid square; the reference still hollow; neither its home',
  );

  ctx.assert.deepEqual(
    asked().sort(),
    ['The pull request: billing-api#103', 'The pull request: billing-web#57'],
    'each asked once',
  );

  ctx.assert.equal(
    await run(`window.peix.session('${ledger.id}').prs.find(pr => pr.number === 57).home`),
    true,
    'the ledger chat is still its home',
  );

  // ---- the square's card says whose reading it is, with the way back
  const hover = async number => {
    for (let step = 0; step < 2; step++) {
      await ctx.settle();

      const at = await json(
        `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector(${JSON.stringify(sq(number))}).getBoundingClientRect())`,
      );

      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    }

    await ctx.waitFor(
      `document.querySelector('#mxtip.on .mtt b')?.textContent === '#${number}' && !!document.querySelector('#mxtip .mto')`,
      {
        what: `#${number}’s card`,
      },
    );

    return json(
      `(t => ({ says: t.querySelector('.mto span').textContent, undo: t.querySelector('.mtundo')?.textContent || null }))(document.querySelector('#mxtip'))`,
    );
  };

  out.card57 = await hover(57);
  ctx.assert.deepEqual(out.card57, { says: 'Works on it — by Haiku: the email reads its balance', undo: 'Undo' });
  await ctx.shot('card');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 700 });
  await ctx.waitFor(`!document.querySelector('#mxtip.on')`, { what: 'the card gone' });
  out.card103 = await hover(103);

  ctx.assert.deepEqual(
    out.card103,
    { says: 'Only refers to it — by Haiku: cited as an example', undo: null },
    'a reference has nothing to undo',
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 700 });
  await ctx.waitFor(`!document.querySelector('#mxtip.on')`, { what: 'the card gone again' });

  // ---- Undo: the rules' reading again; Redo: the reader's
  await hover(57);

  const undoAt = await json(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector('#mxtip .mtundo').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: undoAt.x, y: undoAt.y });
  await ctx.sleep(200);

  ctx.assert.equal(
    await run(`document.querySelector('#mxtip').classList.contains('on')`),
    true,
    'the card stays under the pointer',
  );

  await run(`document.querySelector('#mxtip .mtundo').click()`);

  await ctx.waitFor(`document.querySelector(${JSON.stringify(sq(57))}).classList.contains('far')`, {
    what: 'undone: hollow again',
  });

  ctx.assert.equal((await look())[57].tie, 'named');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 700 });
  await ctx.sleep(300);
  out.undone = await hover(57);

  ctx.assert.deepEqual(out.undone, {
    says: 'Haiku read it as work on this PR — undone: the email reads its balance',
    undo: 'Redo',
  });

  await run(`document.querySelector('#mxtip .mtundo').click()`);

  await ctx.waitFor(`!document.querySelector(${JSON.stringify(sq(57))}).classList.contains('far')`, {
    what: 'redone: solid again',
  });

  ctx.assert.equal(asked().length, 2, 'and nobody was asked again');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 700 });

  // ---- the launcher has the switch
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });

  await run(
    `(q => { q.value = '>haiku'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#pickq'))`,
  );

  await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow')].some(r => /Ask Haiku where the rules cannot tell/.test(r.textContent))`,
    { what: 'its switch among the launcher’s' },
  );

  await run(`document.querySelector('#pick').close()`);
  return out;
}
