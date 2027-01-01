// Branch from here (2026-10-31, round XIV's I6): a copy of a chat in a drawer of its own. What this checks: the header's
// ··· and a card's menu have it; Branch opens the column on the copy — a new id, its drawer attached, the fake started
// as `--resume <id> --fork-session --session-id <new>` —, the chat it copied not resumed nor written to; the two tied both
// ways, the copy a row under the first one's card, each ··· naming the other; a word typed in the copy is its own; one
// closed before a word leaves no card and no row or tie on the first, and the column goes back to it.
// the fake draws once its drawer is fitted: a Linux had its first line up before, and the fit scrolled it out of sight
export const meta = { server: true, fake: true, fixture: 'auto', env: { FAKE_BOOT_MS: '1000' } };
const sid = JSON.stringify;

export default async function (ctx) {
  const out = {};
  const [twoPrs, plain] = ctx.fixture.chats;

  const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;

  const right = sel =>
    ctx.evaluate(
      `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(${sel})`,
    );

  await ctx.waitFor(`!!${card(twoPrs.id)}`, { what: 'the cards' });
  await right(`${card(twoPrs.id)}.querySelector('.title')`);

  out.cardRow = await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(b => b.textContent.startsWith('Branch from here'))?.textContent || null`,
  );

  ctx.assert.match(out.cardRow || '', /^Branch from herea copy in a drawer of its own/, "a card's menu has it");
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // ---- ···'s Branch: the column on the copy, its drawer ----
  await ctx.openChat(plain.id);
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  await ctx.waitFor(`!!document.querySelector('#hmenu[open] #branchBtn')`, { what: '··· with Branch from here' });
  await ctx.settle();
  await ctx.shot('1-menu');
  await ctx.evaluate(`document.querySelector('#branchBtn').click()`);

  const copy = await ctx.waitFor(`(c => c && c !== ${sid(plain.id)} && c)(window.peix.state().current)`, {
    timeout: 10_000,
    what: 'the column on the copy',
  });

  await ctx.waitFor(
    `(s => s?.alive && s.terminal?.exited === null && window.peix.state().termSession === ${sid(copy)})(window.peix.session(${sid(copy)}))`,
    { timeout: 20_000, what: 'its claude up in its drawer, attached' },
  );

  await ctx.waitPrompt();
  out.screen = (await ctx.screen()).find(line => line.startsWith('fake claude')) || '';

  ctx.assert.match(
    out.screen,
    new RegExp(`session ${copy} \\(a branch of ${plain.id.slice(0, 8)}\\)`),
    "claude started as a fork of it, under the board's id",
  );

  ctx.assert.match(ctx.server.logText(), new RegExp(`--resume ${plain.id} --fork-session --session-id ${copy}`));

  out.orig = await ctx.evaluate(
    `(s => ({ alive: s.alive, terminal: s.terminal?.id || null }))(window.peix.session(${sid(plain.id)}))`,
  );

  ctx.assert.deepEqual(out.orig, { alive: false, terminal: null }, 'the chat it copied is not resumed');

  // ---- tied both ways: the chats, the row under the card it copied, each ··· (no word on a card since 2026-12-18) ----
  await ctx.settle();

  out.ties = await ctx.evaluate(
    `[${sid(copy)}, ${sid(plain.id)}].map(id => (window.peix.session(id).links || []).map(link => link.k + ':' + link.dir).join(' '))`,
  );

  ctx.assert.deepEqual(out.ties, ['branch:in', 'branch:out']);

  ctx.assert.equal(
    await ctx.evaluate(
      `document.querySelector('#slist > .card[data-id=${sid(plain.id)}] .gsub .gsr')?.dataset.chat || null`,
    ),
    copy,
    'the copy a row under the card it copied',
  );

  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  out.copyMenu = await ctx.evaluate(`[...document.querySelectorAll('#hmenu [data-lnk]')].map(b => b.textContent)`);
  ctx.assert.deepEqual(out.copyMenu, ['Branched from “Plain chat”']);
  await ctx.settle();
  await ctx.shot('2-copy');
  await ctx.evaluate(`document.querySelector('#hmenu').close()`);

  // ---- a word in the copy is the copy's ----
  await ctx.type('try it the other way');

  await ctx.waitFor(`window.peix.session(${sid(copy)})?.lastPrompt === 'try it the other way'`, {
    timeout: 15_000,
    what: 'the copy taking the word',
  });

  ctx.assert.equal(
    await ctx.evaluate(`window.peix.session(${sid(plain.id)}).lastPrompt`),
    'what day is it?',
    'the chat it copied did not',
  );

  await ctx.openChat(plain.id);
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);
  out.origMenu = await ctx.evaluate(`[...document.querySelectorAll('#hmenu [data-lnk]')].map(b => b.textContent)`);
  ctx.assert.equal(out.origMenu.length, 1);
  ctx.assert.match(out.origMenu[0], /^Its branch “/);
  await ctx.evaluate(`document.querySelector('#hmenu').close()`);
  const term = (await ctx.peix(`session(${sid(copy)})`)).terminal;

  if (term) await ctx.server.api(`/api/terminals/${term.id}`, { method: 'DELETE' });

  // ---- a branch closed before a word (2026-11-04): no transcript was written, so no card, and the column goes back ----
  await ctx.openChat(twoPrs.id);
  await ctx.evaluate(`document.querySelector('#branchBtn').click()`);

  const empty = await ctx.waitFor(`(c => c && c !== ${sid(twoPrs.id)} && c)(window.peix.state().current)`, {
    timeout: 10_000,
    what: 'the column on the empty branch',
  });

  await ctx.waitFor(`(s => s?.alive && s.terminal?.exited === null)(window.peix.session(${sid(empty)}))`, {
    timeout: 20_000,
    what: 'its claude up',
  });

  await ctx.settle();

  out.twins = await ctx.evaluate(
    `[${sid(empty)}, ${sid(twoPrs.id)}].map(id => document.querySelector('#slist > .card[data-id="' + id + '"] .title')?.textContent)`,
  );

  ctx.assert.equal(out.twins[0], out.twins[1], 'two cards, one title: a copy of it, which its chip says');
  const et = (await ctx.peix(`session(${sid(empty)})`)).terminal;

  await ctx.server.api(`/api/terminals/${et.id}`, { method: 'DELETE' });

  await ctx.waitFor(`window.peix.state().current === ${sid(twoPrs.id)}`, {
    timeout: 15_000,
    what: 'the column back on the chat it copied',
  });

  await ctx.settle();

  out.gone = await ctx
    .evaluate(
      `JSON.stringify({ card: !!document.querySelector('#slist > .card[data-id=${sid(empty)}]'), row: !!document.querySelector('#slist > .card[data-id=${sid(twoPrs.id)}] .gsr'), ties: (window.peix.session(${sid(twoPrs.id)}).links || []).length })`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.gone,
    { card: false, row: false, ties: 0 },
    'no card of it, and no row or tie of it on the other',
  );

  await ctx.evaluate(`history.replaceState(null, '', '#${empty}')`);
  await ctx.reload();

  await ctx.waitFor(`window.peix.state().current === ${sid(twoPrs.id)}`, {
    timeout: 15_000,
    what: 'a link to it comes to the same',
  });

  return out;
}
