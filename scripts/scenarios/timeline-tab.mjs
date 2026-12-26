// The timeline tab (2026-10-17): one chat and its PRs in one order. A morning of the made-up storefront chat — four
// prompts, the PRs they opened and answered (gh calls of the chat's own), and GitHub's side from the fake gh, moved
// step by step so the board sees each round come and go as it would: #482 yours (joel reviewed → the chat commented →
// mara asked: your move), #479 kenji's (pushed after your changes → the chat approved), #486 yours (priya reviewed with a
// word → let go), #470 merged long ago and named once. What this checks: ⌥⌘J opens the tab beside the chat, and again fills
// the column; the rows — your prompts, each turn as one line with what it did to a PR, the PRs' events between them —
// in order with a lane per PR in play (the merged one only mentioned stays out); the Now bar; a turn clicked shows it
// in the transcript in the other half.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { slugOf } from '../fixture.mjs';

const root = tmpDir('peix-tv-');
const claudeDir = join(root, 'claude');
const cwd = join(root, 'storefront');
const file = join(root, 'prs.json');

mkdirSync(join(claudeDir, 'sessions'), { recursive: true });
mkdirSync(cwd, { recursive: true });

const now = Date.now();
const at = min => new Date(now - min * 60_000);

const iso = min =>
  at(min)
    .toISOString()
    .replace(/\.\d+Z$/, 'Z');

const PR = number => `https://github.com/acme/storefront/pull/${number}`;

// the chat, written as Claude Code writes it
const id = randomUUID();

const base = {
  isSidechain: false,
  userType: 'external',
  entrypoint: 'cli',
  cwd,
  sessionId: id,
  version: 'fixture',
  gitBranch: 'main',
};

const lines = [];

const you = (min, text) =>
  lines.push({
    ...base,
    parentUuid: null,
    type: 'user',
    uuid: randomUUID(),
    timestamp: at(min).toISOString(),
    message: { role: 'user', content: [{ type: 'text', text }] },
  });

const said = (min, text, end = true) =>
  lines.push({
    ...base,
    parentUuid: null,
    type: 'assistant',
    uuid: randomUUID(),
    timestamp: at(min).toISOString(),
    message: {
      model: 'fixture-1',
      id: `msg_${randomUUID().slice(0, 8)}`,
      type: 'message',
      role: 'assistant',
      content: [{ type: 'text', text }],
      stop_reason: end ? 'end_turn' : 'tool_use',
    },
  });

const tool = (min, name, input, result) => {
  const use = `toolu_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

  lines.push({
    ...base,
    parentUuid: null,
    type: 'assistant',
    uuid: randomUUID(),
    timestamp: at(min).toISOString(),
    message: {
      model: 'fixture-1',
      id: `msg_${use.slice(6, 14)}`,
      type: 'message',
      role: 'assistant',
      content: [{ type: 'tool_use', id: use, name, input }],
      stop_reason: 'tool_use',
    },
  });

  lines.push({
    ...base,
    parentUuid: null,
    type: 'user',
    uuid: randomUUID(),
    timestamp: new Date(at(min).getTime() + 1000).toISOString(),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: use, content: result }] },
  });
};

you(184, 'Declined cards should retry with backoff before we show the error.');
tool(181, 'Edit', { file_path: `${cwd}/src/checkout/payments.ts` }, 'The file has been updated.');
tool(180, 'Bash', { command: 'gh pr create --fill', description: 'Open the PR' }, PR(482));
said(179, `Opened ${PR(482)}: three tries, 200 ms doubling, then the error as before.`);
you(128, `joel reviewed ${PR(482)}, address his two comments`);
tool(120, 'Edit', { file_path: `${cwd}/src/checkout/payments.ts` }, 'The file has been updated.');
tool(118, 'Edit', { file_path: `${cwd}/src/checkout/retry.ts` }, 'The file has been updated.');

tool(
  112,
  'Bash',
  {
    command: `gh pr comment ${PR(482)} --body "Capped the jitter; the retry count is a setting now."`,
    description: 'Answer the review',
  },
  `${PR(482)}#issuecomment-1`,
);

said(111, 'Done: the jitter is capped and the retry count is a setting now. I answered both of joel’s threads.');
you(82, `Now email a receipt after checkout, a separate PR, the way ${PR(470)} split the SDK bump`);
tool(76, 'Edit', { file_path: `${cwd}/src/checkout/receipt.ts` }, 'The file has been updated.');
tool(74, 'Bash', { command: 'gh pr create --fill', description: 'Open the PR' }, PR(486));

said(
  73,
  `Opened ${PR(486)}: the receipt goes out from the order-completed handler, with the order’s lines and totals.`,
);

you(55, `kenji pushed to ${PR(479)}, review it again`);

tool(
  23,
  'Bash',
  { command: `gh pr review ${PR(479)} --approve`, description: 'Approve it' },
  '✓ Approved pull request #479',
);

said(21, 'Approved #479: the two things you asked for are fixed, and the snapshots match.');
const dir = join(claudeDir, 'projects', slugOf(cwd));

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${id}.jsonl`), `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);

// GitHub's side, in three looks
const face = (login, fill) => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="${fill}"/></svg>`,
  )}`,
});

const me = face('me', '#c96442');
const joel = face('joel', '#2e9e6a');
const mara = face('mara', '#d14d72');
const priya = face('priya', '#8a5cf6');
const kenji = face('kenji', '#e5892a');

const pr = overrides => ({
  state: 'OPEN',
  headRefOid: 'A',
  viewerLatestReview: null,
  reviewRequests: { nodes: [] },
  reviews: { nodes: [] },
  comments: { nodes: [] },
  pushes: { nodes: [] },
  asks: { nodes: [] },
  ...overrides,
});

const push = (who, min) => ({
  __typename: 'PullRequestCommit',
  commit: { committedDate: iso(min), author: { user: { login: who.login } } },
});

const ci = state => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } });

function look(step) {
  writeFileSync(
    file,
    JSON.stringify({
      'acme/storefront#482': pr({
        title: 'Retry declined card payments with backoff',
        createdAt: iso(180),
        author: me,
        pushes: { nodes: [push(me, 181)] },
        ...ci(['PENDING', 'SUCCESS', 'FAILURE'][step - 1]),
        reviews: { nodes: [{ author: joel, state: 'COMMENTED', submittedAt: iso(130) }] },
        comments: {
          nodes: [
            ...(step >= 2 ? [{ author: me, createdAt: iso(112) }] : []),
            ...(step >= 3 ? [{ author: mara, createdAt: iso(25) }] : []),
          ],
        },
      }),
      'acme/storefront#479': pr({
        title: 'Product grid follows the dark theme',
        createdAt: iso(300),
        author: kenji,
        headRefOid: 'B',
        viewerLatestReview: { submittedAt: iso(step >= 2 ? 22 : 150), commit: { oid: step >= 2 ? 'B' : 'A' } },
        reviews: {
          nodes: [
            { author: me, state: 'CHANGES_REQUESTED', submittedAt: iso(150) },
            ...(step >= 2 ? [{ author: me, state: 'APPROVED', submittedAt: iso(22) }] : []),
          ],
        },
        pushes: { nodes: [push(kenji, 69), push(kenji, 66), push(kenji, 63), push(kenji, 60)] },
      }),
      'acme/storefront#486': pr({
        title: 'Email a receipt after checkout',
        createdAt: iso(74),
        author: me,
        pushes: { nodes: [push(me, 76)] },
        reviews: { nodes: [{ author: priya, state: 'COMMENTED', submittedAt: iso(40) }] }, // a word: an approval alone is no move
      }),
      'acme/storefront#470': pr({
        state: 'MERGED',
        title: 'Bump the payments SDK to v5',
        createdAt: iso(3 * 1440),
        author: me,
        marks: {
          nodes: [
            {
              __typename: 'MergedEvent',
              createdAt: iso(2 * 1440),
              url: PR(470),
              actor: { login: 'me', __typename: 'User' },
            },
          ],
        },
      }),
    }),
  );
}

look(1);

export const meta = {
  server: true,
  fixture: claudeDir,
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: file,
    FAKEGH_VIEWER: 'me',
    PR_WATCH_MS: '500',
  },
  // the timeline never seen: its word comes up; the properties put away, so the PRs' rows are the header's (2026-12-14)
  prefs: { cards: 'compact', tvSeen: false, gProps: false },
};

export default async function (ctx) {
  const out = {};
  const assert = ctx.assert;

  const turn = number =>
    `document.querySelector('#slist > .card[data-id="${id}"] .mxs[data-url$="/${number}"]')?.dataset.turn`;

  const until = (expr, what) => ctx.waitFor(expr, { timeout: 25_000, what });

  const round = (number, field) =>
    `(window.peix.session('${id}')?.prs || []).find(p => p.url.endsWith('/${number}'))?.rounds?.at(-1)?.${field}`;

  const rows = () =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('#tv .tvl .tvr')].map(r => ({ k: r.className.replace('tvr ', ''), t: [...r.querySelector('.ct').childNodes].map(n => n.textContent).join(' ').replace(/\\s+/g, ' ').trim(), ms: +r.dataset.ms || 0, lanes: r.querySelectorAll('.ln').length, em: [...r.querySelectorAll('.ln em')].map(e => e.className) })))`,
      )
      .then(JSON.parse);

  const click = (sel, alt = false) =>
    ctx.evaluate(
      `document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: ${alt} }))`,
    );

  await ctx.openChat(id);
  await until(`${turn(482)} === 'you' && ${turn(479)} === 'you' && ${turn(486)} === 'you'`, 'three PRs at your move');
  // the board sees each round end as GitHub moves on: your comment on #482, your approval of #479
  look(2);
  await until(`${round(482, 'how')} === 'answered' && ${round(479, 'how')} === 'answered'`, '#482 and #479 answered');
  await ctx.server.post(`/api/sessions/${id}/waive`, { url: PR(486) });
  await until(`${turn(486)} === 'them'`, '#486 let go');
  look(3);
  await until(`${turn(482)} === 'you' && !${round(482, 'end')}`, "mara's comment: #482 at your move again");

  // a chat with PRs, its timeline never seen: a word under the head row says it is there
  await until(`/⌥⌘J/.test(document.querySelector('#tvHint')?.textContent || '')`, "the timeline's word");
  await ctx.settle();
  await ctx.shot('0-hint');
  // ⌥⌘J: the timeline, beside the chat
  await ctx.key('KeyJ');

  await until(
    `!document.querySelector('#tv').hidden && document.querySelector('#tv').closest('#gbodyB') && document.querySelectorAll('#tv .tvr').length > 8`,
    'the timeline in the second half',
  );

  await ctx.settle();

  out.half = await ctx
    .evaluate(
      `JSON.stringify({ strip: document.querySelector('#ptabsB').getBoundingClientRect().height > 0, keys: document.querySelector('#grpB').classList.contains('on') })`,
    )
    .then(JSON.parse);

  assert.deepEqual(out.half, { strip: true, keys: true }, 'its own half, the keys in it, its strip over it');
  out.rows = await rows();

  const yous = out.rows.filter(row => row.k === 'you');
  const cls = out.rows.filter(row => row.k.startsWith('cl'));
  const evs = out.rows.filter(row => row.k.startsWith('ev'));

  assert.equal(yous.length, 4, 'every prompt a bubble');
  assert.equal(cls.length, 4, 'every turn a line');
  assert.match(cls[0].t, /^Claude worked \d+m · 1 edit · opened #482/, `a turn in one line: ${cls[0].t}`);
  assert.match(cls[1].t, /2 edits · commented #482 ✓ answers/, `the push that answered the round: ${cls[1].t}`);
  assert.match(cls[3].t, /reviewed #479 ✓ answers/, cls[3].t);

  assert.ok(
    evs.some(row => /#482 joel reviewed/.test(row.t) && row.em.includes('move')),
    "joel's review: a move, ringed on its lane",
  );

  assert.ok(
    evs.some(row => /#482 mara commented.*reply/i.test(row.t) && row.k.includes('live')),
    "mara's comment: the move still open, tagged with its step",
  );

  assert.ok(
    evs.some(row => /#486 you let this round go/.test(row.t)),
    'the round let go',
  );

  assert.ok(
    evs.some(row => /#482 CI failed/.test(row.t) && row.em.includes('bad')),
    "CI turning red: the ledger's, its mark red",
  );

  assert.ok(
    !out.rows.some(row => /#470/.test(row.t) && row.k.startsWith('ev')),
    'the merged PR, only mentioned, has no events in the narrow',
  );

  assert.equal(out.rows[0].lanes, 4, 'a lane for the chat and each PR in play');

  assert.ok(
    out.rows.every((row, index) => !index || !row.ms || row.ms >= out.rows[index - 1].ms),
    'in the order things happened, newest at the bottom',
  );

  out.now = await ctx.evaluate(
    `[...document.querySelectorAll('#tv .tvnow .tvnr')].map(r => r.dataset.k + ' ' + r.querySelector('.pchip').textContent)`,
  );

  assert.deepEqual(out.now.sort(), ['let #486', 'ok #479', 'you #482'], `the Now bar: ${out.now}`);
  await ctx.shot('1-timeline');

  // ⌥⌘J again: the half fills the column, and back
  await ctx.key('KeyJ');
  await until(`document.querySelector('#groups').classList.contains('zoomed')`, 'the timeline filling the column');
  await ctx.key('KeyJ');
  await until(`!document.querySelector('#groups').classList.contains('zoomed')`, 'the halves back');

  // a turn clicked: the transcript beside it, at that turn
  await ctx.evaluate(`document.querySelectorAll('#tv .tvr.cl')[1].click()`);

  await until(
    `document.querySelector('#log .msg.tvhit') && !document.querySelector('#log').hidden`,
    'the turn lit in the transcript',
  );

  out.hit = await ctx.evaluate(
    `document.querySelector('#log .msg.tvhit').textContent.includes('address his two comments')`,
  );

  assert.ok(out.hit, "the transcript at that turn's prompt");

  // "to the move" in the Now bar
  await ctx.evaluate(`document.querySelector('#tv .tvnr[data-k="you"] .tvgo').click()`);
  await until(`document.querySelector('#tv .tvr.flash')?.textContent.includes('mara')`, 'the move lit');

  // F1 — kenji's four pushes, one line at the last (the move); F2 and F3 — CI passing folds, failing stays
  out.folded = await rows();
  const run = out.folded.find(row => /#479 kenji pushed 4 commits \d+:\d\d\s?[AP]?M?–\d+:\d\d/.test(row.t));

  assert.ok(
    run && run.em.includes('move') && /came round/i.test(run.t),
    `a run is one line, its move kept: ${out.folded.filter(row => /kenji/.test(row.t)).map(row => row.t)}`,
  );

  assert.ok(!out.folded.some(row => /CI passed/.test(row.t)), 'CI passing folded');
  const fold = out.folded.find(row => row.k === 'fold' && /#482 CI/.test(row.t));

  assert.ok(fold, `CI's line in a fold: ${out.folded.filter(row => row.k === 'fold').map(row => row.t)}`);
  await click(`#tv .tvr.fold`);

  await until(
    `document.querySelector('#tv .tvr.fold[aria-expanded="true"]') && [...document.querySelectorAll('#tv .tvr.ev')].some(r => r.textContent.includes('CI passed'))`,
    'the fold opened',
  );

  await click(`#tv .tvr.fold`);

  await until(
    `![...document.querySelectorAll('#tv .tvr.ev')].some(r => r.textContent.includes('CI passed'))`,
    'and folded again',
  );

  // N4's Everything: no runs, no folds, each turn's calls
  await click('#tv [data-bar="all"]');

  await until(
    `location.hash.endsWith('/tl:d=all') && document.querySelectorAll('#tv .tvr.ev[data-url$="/479"]').length >= 5 && document.querySelector('#tv .tvr.cl .tools')`,
    'everything shown',
  );

  out.all = await rows();
  assert.ok(out.all.some(row => /CI passed/.test(row.t)) && !out.all.some(row => row.k === 'fold'), 'no folds');

  assert.ok(
    out.all.some(row => /^Claude .*Edit src\/checkout\/payments\.ts\s*Bash Open the PR/.test(row.t)),
    `a turn's calls listed: ${out.all.filter(row => row.k === 'cl').map(row => row.t)[0]}`,
  );

  await ctx.shot('2-everything');
  await click('#tv [data-bar="all"]');
  await until(`location.hash === '#${id}'`, 'folded again, the default');

  // T3 — the tracks: at the timeline's head. The PR list has none (2026-10-21; its head, 2026-10-17): its foot is a way
  // to the timeline, ⌥⌘J's
  const tracks = host =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('${host} .tvtrk3 .tk3[data-row]')].filter(r => !r.hidden).map(r => r.querySelector('.tl3').textContent))`,
      )
      .then(JSON.parse);

  assert.deepEqual(await tracks('#tv'), ['Chat', '#479', '#482', '#486'], 'the chat and each PR in play, a row each');
  await ctx.evaluate(`document.querySelector('#prToggle').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);

  await until(
    `!document.querySelector('#prlist').hidden && document.querySelector('#prlist #prTl')`,
    'the PR list open, the timeline at its foot',
  );

  assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#prlist .tvtrk3, #prlist .prtrk').length`),
    0,
    'no tracks in the list',
  );

  assert.deepEqual(
    await tracks('#tv'),
    ['Chat', '#479', '#482', '#486'],
    'the timeline keeps its own while the list is open',
  );

  assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#prlist .prround .rtrack').length`),
    0,
    'no strip of its own under a row',
  );

  assert.ok(
    await ctx.evaluate(`document.querySelectorAll('#prlist .prround .pract').length >= 2`),
    "each row's words and buttons kept",
  );

  out.tlBtn = await ctx.evaluate(`document.querySelector('#prlist #prTl').textContent`);
  assert.equal(out.tlBtn, 'Timeline⌥⌘J');
  await ctx.settle();

  await ctx.shot(
    '2-pr-list',
    await ctx.evaluate(
      `(r => ({ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8 }))(document.querySelector('#prlist').getBoundingClientRect())`,
    ),
  );

  // the pointer on mara's move, in the timeline's tracks: the line through every row, and what happened then
  const mv = await ctx.evaluate(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))([...document.querySelectorAll('#tv .tvtrk3 .tk3[data-row$="/482"] .td.mv')].at(-1).getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mv.x, y: mv.y });

  await until(
    `!document.querySelector('#tv .txh').hidden && /mara commented/.test(document.querySelector('#tv .tsay').textContent)`,
    'the crosshair saying what happened at that minute',
  );

  out.cross = await ctx.evaluate(`document.querySelector('#tv .tsay').textContent`);
  await ctx.shot('2-tracks');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: mv.x, y: mv.y, button: 'left', clickCount: 1 });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: mv.x,
    y: mv.y,
    button: 'left',
    clickCount: 1,
  });

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  await until(
    `/kept/.test(document.querySelector('#tv .tsay').textContent) && /mara/.test(document.querySelector('#tv .tsay').textContent)`,
    'a click keeps the line',
  );

  // the list's Timeline: the tab closed, a click brings it back in front
  await ctx.key('KeyW');
  await until(`!window.peix.state().tabs.includes('timeline')`, 'the timeline tab closed');
  await ctx.evaluate(`document.querySelector('#prlist #prTl').click()`);

  await until(
    `window.peix.state().tab === 'timeline' && !document.querySelector('#tv').hidden && document.querySelector('#tv .tvtrk3')`,
    'the timeline again, from the list',
  );

  await ctx.evaluate(`document.querySelector('#prlist #prFold').click()`);

  // N1 — the chips: the chat and each PR, the merged one only mentioned off
  const chips = () =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('#tv .tvc')].map(c => (c.ariaPressed === 'true' ? '+' : '-') + c.textContent.trim()))`,
      )
      .then(JSON.parse);

  const chip = number => `#tv .tvc[data-url$="/${number}"]`;

  out.chips = await chips();

  assert.deepEqual(
    out.chips,
    ['+You', '+Claude', '-#470merged', '+#479answered', '+#482reply', '+#486let go'],
    `the chips: ${out.chips}`,
  );

  // #479 out: its events and its lane go
  await click(chip(479));
  await until(`!document.querySelector('#tv .tvr.ev[data-url$="/479"]')`, '#479 out of the timeline');
  assert.equal((await rows())[0].lanes, 3, 'its lane gone');
  // ⌥-click #482: it alone, and the turns about it (N3's About these, the default once fewer than in play)
  await click(chip(482), true);
  await until(`location.hash.endsWith('/tl:p=storefront.482')`, 'the narrow in the address');
  out.solo = await rows();

  assert.ok(
    out.solo.every(row => !row.k.startsWith('ev') || /#482/.test(row.t)),
    "only #482's events",
  );

  assert.equal(
    out.solo.filter(row => row.k === 'you').length,
    2,
    `the two prompts about #482: ${out.solo.filter(row => row.k === 'you').map(row => row.t)}`,
  );

  assert.equal(
    await ctx.evaluate(`document.querySelector('#tv [data-bar="about"]').getAttribute('aria-pressed')`),
    'true',
    'About these',
  );

  await ctx.shot('2-solo');
  // All turns: every prompt again, #482's events alone
  await click('#tv [data-bar="about"]');
  await until(`document.querySelectorAll('#tv .tvr.you').length === 4`, 'every turn again');
  // ⌥-click it again: everything in play, the address the chat's alone
  await click(chip(482), true);
  await until(`location.hash === '#${id}'`, "in play again: the address the chat's alone");
  // You and Claude, each its own chip: Claude's out — your prompts stay, its turns go, and what the chat did on a PR
  // (said on Claude's line till now) is a row of its own
  const kinds = async () => (await rows()).map(row => row.k);

  await click('#tv .tvc[data-k="claude"]');

  await until(
    `!document.querySelector('#tv .tvr.cl') && document.querySelectorAll('#tv .tvr.you').length === 4`,
    "Claude's turns out, your prompts in",
  );

  out.noClaude = await rows();

  assert.ok(
    out.noClaude.some(row => row.k.startsWith('ev') && /from this chat/.test(row.t)),
    `the chat's own acts as rows: ${out.noClaude.filter(row => row.k.startsWith('ev')).map(row => row.t)}`,
  );

  await until(`location.hash.endsWith('/tl:claude=0')`, 'Claude out in the address');

  await until(
    `document.querySelector('#tv .tvtrk3 [data-row="chat"] .tl3')?.textContent === 'You' && !document.querySelector('#tv .tvtrk3 .tw')`,
    "the chat's track is yours alone",
  );

  // ⌥-click You: your prompts alone — no PR, no turn of Claude's — and again everything in play
  await click('#tv .tvc[data-k="you"]', true);

  await until(
    `document.querySelectorAll('#tv .tvc[aria-pressed="true"]').length === 1 && document.querySelector('#tv .tvc[aria-pressed="true"]').dataset.k === 'you'`,
    'You alone',
  );

  assert.ok(
    (await kinds()).every(kind => kind === 'you'),
    `only your prompts: ${await kinds()}`,
  );

  await click('#tv .tvc[data-k="you"]', true);

  await until(
    `location.hash === '#${id}' && document.querySelectorAll('#tv .tvr.cl').length > 0`,
    'everything in play again',
  );

  // ⌥-click Claude: its turns alone; its menu says so, and brings everything back
  await click('#tv .tvc[data-k="claude"]', true);

  await until(
    `!document.querySelector('#tv .tvr.you') && document.querySelectorAll('#tv .tvr.cl').length > 0 && !document.querySelector('#tv .tvr.ev')`,
    "Claude's turns alone",
  );

  out.ctxWho = await ctx.evaluate(
    `(() => { const b = document.querySelector('#tv .tvc[data-k="claude"]'), c = b.getBoundingClientRect(); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left + 4, clientY: c.top + 4 })); return [...document.querySelectorAll('#ctxm button')].map(b => b.textContent); })()`,
  );

  assert.deepEqual(out.ctxWho, ['Everything in play again', 'Leave them out'], `Claude's chip's menu: ${out.ctxWho}`);
  await ctx.evaluate(`document.querySelector('#ctxm button').click()`);
  await until(`location.hash === '#${id}'`, 'everything in play from the menu');
  // the mentioned one in: its merge
  await click(chip(470));

  await until(
    `[...document.querySelectorAll('#tv .tvr.ev[data-url$="/470"]')].some(r => r.textContent.includes('merged'))`,
    "#470's merge in the timeline",
  );

  assert.match(
    await ctx.evaluate(`document.querySelector('#tv .tvtrk3 .tnf').textContent`),
    /^#470 — nothing in the last \d+ h$/,
    'its track folded: nothing of it in the window',
  );

  // the right-click menu on a chip
  out.ctx = await ctx.evaluate(
    `(() => { const c = document.querySelector('${chip(486)}').getBoundingClientRect(); document.querySelector('${chip(486)}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left + 4, clientY: c.top + 4 })); return [...document.querySelectorAll('#ctxm button')].map(b => b.textContent); })()`,
  );

  assert.deepEqual(out.ctx, ['Only this one', 'Leave it out', 'Open it on GitHub'], `the chip's menu: ${out.ctx}`);
  await ctx.evaluate(`document.querySelector('#ctxm button').click()`);
  await until(`location.hash.endsWith('/tl:p=storefront.486')`, '#486 alone from the menu');
  // a reload keeps the narrow and the tab
  await ctx.reload();
  await ctx.openChat(id);

  await until(
    `!document.querySelector('#tv').hidden && document.querySelectorAll('#tv .tvc[aria-pressed="true"][data-url]').length === 1 && document.querySelector('#tv .tvc[aria-pressed="true"][data-url]').dataset.url.endsWith('/486')`,
    'the narrow and the tab after a reload',
  );

  // N5 — the header's your-move tag: the timeline on that PR alone, at its move
  await ctx.evaluate(`document.querySelector('#shead .hmove').click()`);

  await until(
    `document.querySelector('#tv .tvc[aria-pressed="true"][data-url]')?.dataset.url.endsWith('/482') && document.querySelectorAll('#tv .tvc[aria-pressed="true"][data-url]').length === 1 && document.querySelector('#tv .tvr.flash')?.textContent.includes('mara')`,
    "soloed on #482 and gone to mara's move",
  );

  // …and an alert's address: the same
  await click(chip(482), true); // everything in play first
  await ctx.evaluate(`location.hash = '${id}/tl:p=storefront.479'`);

  await until(
    `document.querySelector('#tv .tvc[aria-pressed="true"][data-url]')?.dataset.url.endsWith('/479') && document.querySelectorAll('#tv .tvc[aria-pressed="true"][data-url]').length === 1`,
    "the alert's address soloed on #479",
  );

  assert.equal(
    await ctx.evaluate(`!document.querySelector('#tvHint') && window.peix.prefs().tvSeen`),
    true,
    'seen: the word gone, and for good',
  );

  // …and the card's move line, clicked as a hand would from home: the chat, its timeline on that PR, at the move
  await click(chip(479), true); // everything in play first
  await ctx.key('Digit0'); // ⌥⌘0, home
  await until(`!window.peix.state().current && !!document.querySelector('#home')`, 'home');
  await ctx.settle();

  const mvAt = await ctx
    .evaluate(
      `(() => { const r = document.querySelector('#slist > .card .prmove').getBoundingClientRect(); return JSON.stringify({ x: r.left + 12, y: r.top + r.height / 2 }); })()`,
    )
    .then(JSON.parse);

  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await ctx.send('Input.dispatchMouseEvent', { type, x: mvAt.x, y: mvAt.y, button: 'left', clickCount: 1 });
  }

  await until(
    `!document.querySelector('#tv').hidden && document.querySelector('#tv .tvc[aria-pressed="true"][data-url]')?.dataset.url.endsWith('/482') && document.querySelectorAll('#tv .tvc[aria-pressed="true"][data-url]').length === 1 && document.querySelector('#tv .tvr.flash')?.textContent.includes('mara')`,
    "the card's move line: soloed on #482, at mara's move",
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  // a PR row's Timeline: that PR alone
  if (!(await ctx.evaluate(`!!window.peix.prefs().prsOpen`))) {
    await ctx.evaluate(`document.querySelector('#prToggle').click()`);
  }

  await click('#prlist .pract[data-pract="timeline"][data-url$="/479"]');

  await until(
    `document.querySelector('#tv .tvc[aria-pressed="true"][data-url]')?.dataset.url.endsWith('/479') && document.querySelectorAll('#tv .tvc[aria-pressed="true"][data-url]').length === 1`,
    "the row's Timeline: #479 alone",
  );

  await ctx.evaluate(`document.querySelector('#prlist #prFold').click()`);

  // a card's right-click: Open its timeline — at the move it is on
  out.cardCtx = await ctx.evaluate(
    `(() => { const c = document.querySelector('#slist > .card'), r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 10 })); return [...document.querySelectorAll('#ctxm button')].map(b => b.firstChild.textContent); })()`,
  );

  assert.ok(out.cardCtx.includes('Open its timeline'), `the card's menu: ${out.cardCtx}`);

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(b => b.firstChild.textContent === 'Open its timeline').click()`,
  );

  await until(
    `document.querySelector('#tv .tvc[aria-pressed="true"][data-url]')?.dataset.url.endsWith('/482') && document.querySelectorAll('#tv .tvc[aria-pressed="true"][data-url]').length === 1`,
    "the card's menu: #482 alone, at the move",
  );

  // narrow: what has no room goes into its ···, first of all the two switches; then every PR as a switch
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 860,
    height: 860,
    deviceScaleFactor: 2,
    mobile: false,
  });

  await ctx.settle();

  out.narrow = await ctx
    .evaluate(
      `(() => { const bar = document.querySelector('#tv .tbar'), gone = [...bar.querySelectorAll('[data-bar]')].filter(b => !b.offsetWidth).map(b => b.dataset.bar); bar.querySelector('[data-more]').click(); const rows = [...document.querySelectorAll('#ctxm button')].map(b => b.firstChild.textContent); document.querySelector('#ctxm').close(); return JSON.stringify({ gone, over: bar.scrollWidth > bar.clientWidth, height: bar.offsetHeight, rows }); })()`,
    )
    .then(JSON.parse);

  assert.ok(out.narrow.gone.includes('all') && !out.narrow.over, `folded, none cut: ${JSON.stringify(out.narrow)}`);
  assert.equal(out.narrow.height, 36, 'one row');

  assert.ok(
    ['Everything', 'You — your prompts', 'Claude — its turns', 'Everything in play'].every(words =>
      out.narrow.rows.some(row => row.startsWith(words)),
    ),
    `its ··· has what went, then every switch: ${out.narrow.rows}`,
  );

  await ctx.shot('3-narrow');
  await ctx.send('Emulation.clearDeviceMetricsOverride');

  // what comes in draws from the chat's last line on, whose lane goes on down: the rows before it are those that were there
  await ctx.evaluate(
    `{ const all = [...document.querySelectorAll('#tv .tvr')]; window.rowsWere = all.slice(0, all.findLastIndex(row => row.matches('.cl'))); }`,
  );

  you((now - Date.now()) / 60_000, `What is left on ${PR(482)}?`);
  appendFileSync(join(dir, `${id}.jsonl`), `${JSON.stringify(lines.at(-1))}\n`);
  await until(`/What is left/.test([...document.querySelectorAll('#tv .tvr.you')].at(-1)?.textContent)`, 'its row');

  out.kept = await ctx
    .evaluate(`JSON.stringify([window.rowsWere.length, window.rowsWere.filter(row => row.isConnected).length])`)
    .then(JSON.parse);

  assert.ok(out.kept[0] > 2 && out.kept[1] === out.kept[0], `the rows before it stay: ${out.kept}`);
  return out;
}
