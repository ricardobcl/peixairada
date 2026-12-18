// A card's PRs as a matrix (2026-11-01, round XVI's M5; the one way since 2026-11-03). GitHub
// is the fake gh. Five chats: one on a stack of three PRs in one repo (#11 › #12 › #13, each based on the one before) and
// a merged PR elsewhere that GitHub updated last, #12 at your move; one on a lone PR whose checks fail; one on a lone PR
// that waits on others; one on a merged, a closed and an open PR named in another order than GitHub updated them; one
// on thirty. What this checks: a square a PR in its state's colour, a draft hollow, in stack order, a stack's joined by
// a line and a PR on its own apart, 9 px however many and nothing round any (2026-11-01, later); a number only on a
// card of one PR, hidden while the card's line names it (2026-12-18), in the ink the list's marks share; past four
// PRs the four most pressing and a count of the rest, nothing scrolling, the project's name whole; no tooltip of the
// system's, but a square's card under the pointer (its repo and state, number and title, CI, place in the stack, whose
// move), coming on a spring with the square lifted, going from square to square, the number's its PR's; a square's
// click (its PR) and its right-click menu; the pointer at rest on the card bringing up every PR with its title, a
// stack's rows together — not at once, and gone for a square's card. And none with the PRs left off the cards.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const dir = tmpDir('peix-mx-');
const file = join(dir, 'prs.json');

const ago = min => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');

const face = login => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#2e9e6a"/><text x="8" y="12" font-size="10" text-anchor="middle" fill="#fff">${login[0]}</text></svg>`,
  )}`,
});

const ci = state => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } });

const pr = fields => ({
  isDraft: false,
  isCrossRepository: false,
  author: face('me'),
  reviewRequests: { nodes: [] },
  reviews: { nodes: [] },
  comments: { nodes: [] },
  ...fields,
});

const MANY = Array.from({ length: 30 }, (_, index) => 41 + index); // #41…#70, #70 updated last

writeFileSync(
  file,
  JSON.stringify({
    'acme/app#11': pr({
      state: 'OPEN',
      title: 'The client',
      baseRefName: 'main',
      headRefName: 'retry-client',
      createdAt: ago(300),
      updatedAt: ago(250),
      ...ci('SUCCESS'),
    }),
    'acme/app#12': pr({
      state: 'OPEN',
      title: 'The backoff',
      baseRefName: 'retry-client',
      headRefName: 'retry-backoff',
      createdAt: ago(200),
      updatedAt: ago(5),
      ...ci('PENDING'),
      comments: { nodes: [{ author: face('joel'), createdAt: ago(5) }] },
    }),
    'acme/app#13': pr({
      state: 'OPEN',
      isDraft: true,
      title: 'The error page',
      baseRefName: 'retry-backoff',
      headRefName: 'retry-page',
      createdAt: ago(100),
      updatedAt: ago(90),
      ...ci('FAILURE'),
    }),
    'acme/docs#5': pr({
      state: 'MERGED',
      title: 'Document the retries',
      baseRefName: 'main',
      headRefName: 'retry-docs',
      createdAt: ago(400),
      updatedAt: ago(1),
    }),
    'acme/app#21': pr({
      state: 'OPEN',
      title: 'Alone',
      baseRefName: 'main',
      headRefName: 'alone',
      createdAt: ago(50),
      updatedAt: ago(40),
      ...ci('FAILURE'),
    }),
    'acme/app#22': pr({
      state: 'OPEN',
      title: 'Waiting',
      baseRefName: 'main',
      headRefName: 'waiting',
      createdAt: ago(60),
      updatedAt: ago(30),
      ...ci('SUCCESS'),
    }),
    'acme/app#31': pr({
      state: 'MERGED',
      title: 'Shipped',
      baseRefName: 'main',
      headRefName: 'shipped',
      createdAt: ago(900),
      updatedAt: ago(800),
    }),
    'acme/app#32': pr({
      state: 'CLOSED',
      title: 'Dropped',
      baseRefName: 'main',
      headRefName: 'dropped',
      createdAt: ago(800),
      updatedAt: ago(10),
    }),
    'acme/app#33': pr({
      state: 'OPEN',
      title: 'Still open',
      baseRefName: 'main',
      headRefName: 'still',
      createdAt: ago(700),
      updatedAt: ago(60),
      ...ci('SUCCESS'),
    }),
    ...Object.fromEntries(
      MANY.map(prNumber => [
        `acme/app#${prNumber}`,
        pr({
          state: prNumber % 7 ? 'OPEN' : 'MERGED',
          title: `Part ${prNumber}`,
          baseRefName: 'main',
          headRefName: `part-${prNumber}`,
          createdAt: ago(2000),
          updatedAt: ago(prNumber === 70 ? 2 : 1000 - prNumber),
        }),
      ]),
    ),
  }),
);

export const meta = {
  realMotion: true,
  server: true,
  fixture: 'auto',
  prefs: { sessionsWidth: 320 },
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: file,
    FAKEGH_VIEWER: 'me',
  },
};

const pull = (repo, prNumber) => `https://github.com/acme/${repo}/pull/${prNumber}`;

export default async function (ctx) {
  const out = {};
  const cwd = join(dir, 'mx-repo');
  const now = Date.now();

  const {
    chats: [stack, lone, waits, upd, many],
  } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'On a stack',
      prompt: `the stack: ${pull('app', 11)} ${pull('app', 12)} ${pull('app', 13)}, and ${pull('docs', 5)}`,
      reply: 'looked',
      at: new Date(now - 60_000),
    },
    { cwd, title: 'On one', prompt: `look at ${pull('app', 21)}`, reply: 'looked', at: new Date(now - 120_000) },
    { cwd, title: 'On one more', prompt: `look at ${pull('app', 22)}`, reply: 'looked', at: new Date(now - 150_000) },
    {
      cwd,
      title: 'On three',
      prompt: `look at ${pull('app', 32)}, ${pull('app', 33)} and ${pull('app', 31)}`,
      reply: 'looked',
      at: new Date(now - 180_000),
    },
    {
      cwd,
      title: 'On thirty',
      prompt: `the parts: ${MANY.map(prNumber => pull('app', prNumber)).join(' ')}`,
      reply: 'looked',
      at: new Date(now - 240_000),
    },
  ]);

  const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;

  await ctx.waitFor(
    `${card(stack.id)}?.querySelector('.mxs[data-step="reply"]') && ${card(stack.id)}.querySelectorAll('.mxs[data-state="open"]').length === 2 && ${card(lone.id)}?.querySelector('.mxs[data-step="fix"]')` +
      ` && ${card(waits.id)}?.querySelector('.mxs[data-step="wait"]') && ${card(upd.id)}?.querySelector('.mxs[data-state="closed"]') && ${card(many.id)}?.querySelector('.mxmore')?.textContent.startsWith('+26')`,
    { timeout: 30_000, what: 'the PR states and branches from the fake gh' },
  );

  await ctx.evaluate(`window.open = url => { (window.__opened ||= []).push(url); return null; }`);
  await ctx.settle();

  /** A card's matrix: the number and its colour, each square (number, state, * the numbered one), its stacks, the box. */
  const look = id =>
    ctx
      .evaluate(
        `JSON.stringify((c => { const m = c.querySelector('.tmx'), n = m?.querySelector('.mxn'), g = m?.querySelector('.mxg'), lead = m?.querySelector('.mxs.lead');
    const num = a => a.dataset.url.split('/').pop(), cs = e => getComputedStyle(e), rect = e => e.getBoundingClientRect();
    return { num: n?.textContent.replace(/[,—].*$/s, '').trim(), you: n?.classList.contains('you'), ink: n && cs(n).color, hidden: n && cs(n).display === 'none',
      said: m?.querySelector(':scope > .vh')?.textContent, more: (b => b && { text: b.firstChild.textContent, step: b.dataset.step, says: b.dataset.tip ?? b.title })(m?.querySelector('.mxmore')),
      line: c.querySelector('.state.prmove .q')?.textContent || null,
      squares: [...(m?.querySelectorAll('.mxs') || [])].map(a => '#' + num(a) + ':' + a.dataset.state + (a.classList.contains('lead') ? '*' : '')),
      stacks: [...(m?.querySelectorAll('.mxc') || [])].map(x => x.querySelectorAll('.mxs').length + '/' + x.querySelectorAll('s').length),
      round: [...(m?.querySelectorAll('.mxs:not([data-state="draft"])') || [])].map(q => cs(q).outlineStyle + ' ' + cs(q).boxShadow).filter(x => x !== 'none none'),
      tips: m ? m.querySelectorAll('[title]').length : 0,
      draft: (d => d && { bg: cs(d).backgroundColor, shadow: cs(d).boxShadow })(m?.querySelector('.mxs[data-state="draft"]')),
      size: (q => q && Math.round(rect(q).width))(m?.querySelector('.mxs')),
      box: g && { w: g.clientWidth, sw: g.scrollWidth, x: Math.round(g.scrollLeft), ofl: g.classList.contains('ofl'), ofr: g.classList.contains('ofr'), mask: cs(g).maskImage || cs(g).webkitMaskImage },
      leadIn: lead && g && (r => (b => r.left >= b.left && r.right <= b.right)(rect(g)))(rect(lead)),
      nx: n && Math.round(rect(n).left), repo: (r => r && { w: r.clientWidth, sw: r.scrollWidth })(c.querySelector('.top .repo')),
      shown: m ? rect(m).width > 0 : false };
  })(${card(id)}))`,
      )
      .then(JSON.parse);

  // the list's marks in one ink, your move alone the accent (card-marks.css): the accent towards the ink, 4.5:1 in either
  // half; any other number a step from the muted towards the ink
  const tone = css =>
    ctx.evaluate(
      `(e => { e.style.color = ${JSON.stringify(css)}; document.querySelector('#slist .tmx').append(e); const c = getComputedStyle(e).color; e.remove(); return c; })(document.createElement('i'))`,
    );

  const accent = await tone('color-mix(in srgb, var(--accent) 70%, var(--ink))');
  const ink = await tone('color-mix(in srgb, var(--muted) 80%, var(--ink))');

  ctx.assert.notEqual(accent, ink, 'the move’s colour is not the marks’ ink');

  out.stack = await look(stack.id);

  ctx.assert.deepEqual(
    out.stack.squares,
    ['#11:open', '#12:open*', '#13:draft', '#5:merged'],
    'a square a PR, by repo and number, the stack base first, #12 the numbered one',
  );

  ctx.assert.deepEqual(
    out.stack.stacks,
    ['3/2', '1/0'],
    'the stack of three joined by two lines, the merged PR on its own apart',
  );

  ctx.assert.deepEqual(
    [out.stack.num, out.stack.said, out.stack.more],
    [undefined, '4 PRs: ', null],
    'four PRs: no number, the hidden words count them; four squares, none counted',
  );

  ctx.assert.deepEqual(
    [out.stack.round, out.stack.tips],
    [[], 0],
    'nothing round any square, the numbered one either; no tooltip of the system’s',
  );

  ctx.assert.ok(
    /rgba\(0, 0, 0, 0\)|transparent/.test(out.stack.draft.bg) && /inset/.test(out.stack.draft.shadow),
    `a draft hollow: ${JSON.stringify(out.stack.draft)}`,
  );

  ctx.assert.equal(out.stack.size, 9, '9 px squares');
  out.lone = await look(lone.id);

  ctx.assert.deepEqual(
    [out.lone.num, out.lone.you, out.lone.squares, out.lone.hidden, out.lone.line?.split(' ')[0]],
    ['#21', true, ['#21:open*'], true, '#21'],
    'a lone PR whose checks fail: the card’s line names it, a fix, so its number is hidden',
  );

  ctx.assert.ok(out.lone.ink !== ink && out.lone.ink !== accent, `in that step’s colour: ${out.lone.ink}`);
  out.waits = await look(waits.id);

  ctx.assert.deepEqual(
    [out.waits.num, out.waits.you, out.waits.hidden, out.waits.ink, out.waits.line],
    ['#22', false, false, ink, null],
    'a lone PR that waits on others: its number, in the marks’ ink, the one place the card names it',
  );

  out.upd = await look(upd.id);

  ctx.assert.deepEqual(
    [out.upd.num, out.upd.squares],
    [undefined, ['#31:merged', '#32:closed*', '#33:open']],
    'three PRs, no number; the one GitHub updated last its card’s, whatever order the chat named them in',
  );

  ctx.assert.equal(
    await ctx.evaluate(`window.peix.session(${JSON.stringify(upd.id)}).prs.find(p => p.number === 32).updated`),
    JSON.parse(readFileSync(file, 'utf8'))['acme/app#32'].updatedAt,
    'GitHub’s updatedAt on the chat’s PR',
  );

  out.many = await look(many.id);

  ctx.assert.deepEqual(
    [out.many.size, out.many.squares, out.many.num, out.many.more],
    [
      9,
      ['#69:open', '#68:open', '#67:open', '#66:open'],
      undefined,
      { text: '+26', step: 'wait', says: '26 more PRs — 21 waiting, 5 done\nclick: list them' },
    ],
    'thirty: the four most pressing, the newest first, then how many more and, under the pointer, what they hold',
  );

  ctx.assert.ok(
    out.many.box.sw <= out.many.box.w + 1 && !out.many.box.ofl && !out.many.box.ofr,
    `nothing scrolls: ${JSON.stringify(out.many.box)}`,
  );

  ctx.assert.ok(out.many.repo.sw <= out.many.repo.w + 1, `the project's name whole: ${JSON.stringify(out.many.repo)}`);
  await ctx.shot('matrix');

  // the count: the chat, its properties at the step of the first it holds
  await ctx.evaluate(`${card(many.id)}.querySelector('.mxmore').click()`);

  await ctx.waitFor(
    `window.peix.state().current === ${JSON.stringify(many.id)} && (!!document.querySelector('#props .gpsec[data-sec="wait"].lit') || !document.querySelector('#prlist').hidden)`,
    { what: 'the chat open, its PRs listed at Waiting' },
  );

  // a square: its card under the pointer — on a spring, the square lifted —, from square to square, the number's
  const sq = prNumber => `${card(stack.id)}.querySelector('.mxs[data-url$="/pull/${prNumber}"]')`;

  const centre = el =>
    ctx.evaluate(`(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(${el}.getBoundingClientRect())`);

  const tipSays = () =>
    ctx
      .evaluate(
        `JSON.stringify((t => ({ repo: t.querySelector('.mtr').textContent, state: t.querySelector('.mts').textContent, title: t.querySelector('.mtt').textContent,
    ck: t.querySelector('.mtck')?.textContent || '', stack: t.querySelector('.mtk')?.textContent || '', move: t.querySelector('.mtm')?.textContent || '', clear: (r => (m => r.bottom <= m.top || r.top >= m.bottom)(${card(stack.id)}.querySelector('.tmx').getBoundingClientRect()))(t.getBoundingClientRect()) }))(document.querySelector('#mxtip')))`,
      )
      .then(JSON.parse);

  const at12 = await centre(sq(12));

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at12.x, y: at12.y });
  await ctx.waitFor(`document.querySelector('#mxtip.on')`, { what: '#12’s card' });

  out.spring = await ctx.evaluate(
    `document.querySelector('#mxtip').getAnimations().filter(a => a.transitionProperty === 'transform').map(a => a.effect.getComputedTiming().easing.slice(0, 7))`,
  );

  ctx.assert.deepEqual(out.spring, ['linear('], 'it comes on the spring');
  await ctx.settle();
  out.card12 = await tipSays();

  ctx.assert.deepEqual(
    out.card12,
    {
      repo: 'acme/app',
      state: 'Open',
      title: '#12The backoff',
      ck: 'checks running',
      stack: '2 of 3 in a stack',
      move: 'Reply1 comment from joel',
      clear: true,
    },
    'its repo and state, number and title, CI, place in the stack, its step and why — over the square or, at the list’s top, under it',
  );

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[${sq(12)}.classList.contains('hot'), getComputedStyle(${sq(12)}).scale, !!document.querySelector('#rpop.on')]`,
    ),
    [true, '1.3', false],
    'its square lifted; nothing else up',
  );

  const at5 = await centre(sq(5));

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at5.x, y: at5.y });

  await ctx.waitFor(`document.querySelector('#mxtip.on .mtt')?.textContent.startsWith('#5')`, {
    what: 'on to #5’s card',
  });

  await ctx.settle();
  out.card5 = await tipSays();

  ctx.assert.deepEqual(
    [out.card5.repo, out.card5.state, out.card5.title, out.card5.stack],
    ['acme/docs', 'Merged', '#5Document the retries', ''],
    'a merged one on its own says so',
  );

  const sq22 = `${card(waits.id)}.querySelector('.mxs')`;
  const atN = await centre(`${card(waits.id)}.querySelector('.mxn')`);

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: atN.x, y: atN.y });

  await ctx.waitFor(`document.querySelector('#mxtip.on .mtt')?.textContent.startsWith('#22')`, {
    what: 'the number’s card',
  });

  ctx.assert.deepEqual(
    await ctx.evaluate(`[${sq22}.classList.contains('hot'), ${sq(5)}.classList.contains('hot')]`),
    [true, false],
    'the number lifts the square it names',
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  await ctx.waitFor(`!document.querySelector('#mxtip.on') && !${sq22}.classList.contains('hot')`, {
    what: 'the card gone with the pointer',
  });

  // its click and its right-click menu
  await ctx.evaluate(`${sq(11)}.click()`);

  await ctx.waitFor(`(window.__opened || []).includes(${JSON.stringify(pull('app', 11))})`, {
    what: 'the square’s PR opened',
  });

  const at11 = await ctx.evaluate(
    `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(${sq(11)}.getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: at11.x,
    y: at11.y,
    button: 'right',
    clickCount: 1,
  });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: at11.x,
    y: at11.y,
    button: 'right',
    clickCount: 1,
  });

  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the square’s menu' });
  out.menu = await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(b => b.textContent)`);

  ctx.assert.ok(
    out.menu[0] === 'Open the PR' && out.menu.some(label => label.startsWith('Take it off')),
    `the chip's menu: ${out.menu}`,
  );

  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // the pointer at rest on the card: every PR, the matrix's order, with its title; the stack's rows together — after a
  // while, not at once
  const atT = await centre(`${card(stack.id)}.querySelector('.title')`);

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: atT.x, y: atT.y });
  await ctx.sleep(250);
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#rpop.on')`), false, 'not at once');
  await ctx.waitFor(`document.querySelector('#rpop.on .rpr.mx')`, { what: 'every PR with the pointer at rest' });

  out.pop = await ctx
    .evaluate(
      `JSON.stringify({ rows: [...document.querySelectorAll('#rpop .rpr.mx')].map(r => r.querySelector('.pchip').textContent + ' ' + r.querySelector('.h').textContent + ' · ' + r.querySelector('.st').textContent + (r.dataset.k === 'you' ? ' · your move' : '')),
    stack: document.querySelectorAll('#rpop .rstk > .rpr').length, head: document.querySelector('#rpop .rph').textContent, ck: document.querySelector('#rpop .rpr.mx .s').textContent })`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.pop.rows,
    [
      'app#11 The client · open',
      'app#12 The backoff · open · your move',
      'app#13 The error page · draft',
      'docs#5 Document the retries · merged',
    ],
    'every PR, named with its repo since the chat’s span two, and titled, in the matrix’s order',
  );

  ctx.assert.deepEqual([out.pop.stack, out.pop.head], [3, 'this chat’s PRs · 4'], 'the stack’s three together');
  ctx.assert.ok(out.pop.ck.includes('checks passed'), `a PR's CI: ${out.pop.ck}`);
  await ctx.shot('popover');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at11.x, y: at11.y });

  await ctx.waitFor(`!document.querySelector('#rpop.on') && document.querySelector('#mxtip.on')`, {
    what: 'a square’s card in its place',
  });

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  // with no PRs on cards, the matrix hidden
  await ctx.evaluate(`document.querySelector('#rail [data-code="Comma"]').click()`);
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="list"]').click()`);
  await ctx.waitFor(`document.querySelector('#cardLab [data-part="prs"]')`, { what: 'the card in the pane' });

  // with the line left off the cards, a lone PR's number says it again
  await ctx.evaluate(`document.querySelector('#cardLab [data-part="move"]').click()`);
  await ctx.settle();
  out.lineless = await look(lone.id);
  ctx.assert.deepEqual([out.lineless.num, out.lineless.hidden], ['#21', false], 'no line, the number shown');
  await ctx.evaluate(`document.querySelector('#cardLab [data-part="prs"]').click()`);
  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.settle();
  ctx.assert.equal((await look(stack.id)).shown, false, 'the matrix hidden with the PRs');

  return out;
}
