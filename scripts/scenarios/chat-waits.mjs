// A chat that waits on somebody (2026-12-23, server/waits.mjs): its foot says on whom and what wakes it, with a switch and
// the words the board types then. What this checks: the line under the chat, over the resume bar, and no row slid; the
// switch off and on again; its own words, written there and given back; the PR's author pushes — the board's words in the
// transcript as its own, with what moved, and "looked …, nothing new" at the foot and on the card, which stays unread by
// nobody: no badge, no edge; Settings › Loops has the switch and the words for every chat; an answer that finds something
// is a new reply.
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { replyLines } from '../fixture.mjs';

const dir = tmpDir('peix-waits-');
const files = { prs: join(dir, 'prs.json'), look: join(dir, 'look') };
const iso = ago => new Date(Date.now() - ago).toISOString().replace(/\.\d{3}Z$/, 'Z');
const user = login => ({ login, __typename: 'User' });
const HOUR = 3_600_000;

const pr = (more = {}) => ({
  state: 'OPEN',
  title: 'Retry declined refunds',
  author: user('noor'),
  createdAt: iso(5 * HOUR),
  updatedAt: iso(HOUR),
  headRefOid: 'aaa1',
  headRefName: 'retry',
  viewerLatestReview: { submittedAt: iso(HOUR), state: 'CHANGES_REQUESTED', commit: { oid: 'aaa1' } },
  reviews: { nodes: [{ author: user('me'), state: 'CHANGES_REQUESTED', submittedAt: iso(HOUR), url: 'https://x' }] },
  ...more,
});

const push = oid =>
  pr({
    headRefOid: oid,
    pushes: { nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: iso(0), actor: user('noor') }] },
  });

const gh = value =>
  writeFileSync(files.prs, JSON.stringify({ 'acme/repo-a#12': value, 'acme/repo-a#13': { state: 'MERGED' } }));

gh(pr());

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  prefs: { cards: 'compact', cardsEven: true },
  env: {
    FAKEGH_PRS: files.prs,
    FAKE_LOOK: files.look,
    PR_WATCH_MS: '300',
    PR_TTL_MS: '1',
    REGISTRY_POLL_MS: '300',
    WAITS_TICK_MS: '100',
    WAIT_SETTLE_MS: '400',
  },
};

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const { assert } = ctx;
  const card = `#slist > .card[data-id="${two.id}"]`;
  const foot = () => ctx.evaluate(`document.querySelector('#waitline .t')?.textContent || ''`);

  const says = (what, text) =>
    ctx.waitFor(`document.querySelector('#waitline .t')?.textContent.includes(${JSON.stringify(text)})`, {
      what,
      timeout: 15_000,
    });

  await ctx.server.api('api/loops/rules', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quiet: null, usageLine: null }),
  });

  await ctx.server.api('api/auto', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ looks: { on: true } }), // off at first
  });

  await ctx.openChat(two.id);

  appendFileSync(
    two.file,
    `${replyLines({ id: two.id, cwd: two.cwd, text: 'Posted: 2 points, and I asked for changes.', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await says('it says on whom it waits', 'Looks again when repo-a#12 moves');
  assert.match(await foot(), /^Waits on noor/);
  await ctx.settle();
  await ctx.shot('waits');

  const rows = JSON.parse(
    await ctx.evaluate(
      `JSON.stringify(['#shead', '#groups', '#waitline', '#resume'].map(sel => (r => [Math.round(r.top), Math.round(r.bottom)])(document.querySelector(sel).getBoundingClientRect())))`,
    ),
  );

  assert.equal(rows[1][1], rows[2][0], 'the line is right under the chat');
  assert.equal(rows[2][1], rows[3][0], 'and over the resume bar');

  await ctx.evaluate(`document.querySelector('#waitSw').click()`);
  await says('its switch off', 'Look again when repo-a#12 moves');

  assert.equal(
    await ctx.evaluate(`!!document.querySelector('#waitWords')`),
    false,
    'no words with nothing to say them',
  );

  await ctx.evaluate(`document.querySelector('#waitSw').click()`);
  await says('and on again', 'Looks again when');

  await ctx.evaluate(`document.querySelector('#waitWords').focus()`);
  await ctx.fill('#waitWords', 'check again, and rebase if it needs it');
  await ctx.evaluate(`document.querySelector('#waitWords').blur()`);
  await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)}).wait?.words`, { what: 'its own words kept' });
  await ctx.sleep(1200); // GitHub's look after the turn's end

  gh(push('bbb2'));
  await says('it looked', 'nothing new');
  await ctx.waitFor(`document.querySelector('#log .msg.looks')`, { what: 'the board’s words in the transcript' });

  const typed = JSON.parse(
    await ctx.evaluate(
      `JSON.stringify((m => [m.querySelector('.who').textContent, m.querySelector('.text').textContent.trim(), m.querySelector('.lookwhy').textContent])([...document.querySelectorAll('#log .msg.looks')].at(-1)))`,
    ),
  );

  assert.match(typed[0], /^The board, in your words/);
  assert.equal(typed[1], 'check again, and rebase if it needs it');
  assert.equal(typed[2], 'repo-a#12: noor force-pushed');

  await ctx.waitFor(`document.querySelector('${card} .prlook')`, { what: 'the card’s word' });

  const quiet = JSON.parse(
    await ctx.evaluate(
      `JSON.stringify((c => [c.querySelector('.prlook')?.textContent, c.classList.contains('newreply'), !!c.querySelector('.badge')])(document.querySelector('${card}')))`,
    ),
  );

  assert.match(quiet[0], /^looked .*, nothing new$/);
  assert.deepEqual(quiet.slice(1), [false, false], 'nothing new calls nobody');
  await ctx.settle();
  await ctx.shot('nothing-new');

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="loops"]').click()`);
  assert.equal(await ctx.evaluate(`document.querySelector('#lkWords').value`), 'check again');
  await ctx.settle();
  await ctx.shot('settings');
  await ctx.evaluate(`document.querySelector('#lkOn').click()`);

  await ctx.waitFor(`document.querySelector('#waitline .t').textContent.includes('Look again when')`, {
    what: 'off for every chat',
  });

  await ctx.evaluate(`document.querySelector('#lkOn').click()`);
  await ctx.waitFor(`document.querySelector('#waitline .t').textContent.includes('Looks again')`, { what: 'and on' });
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  writeFileSync(files.look, 'Both points are fixed. Approve it?');
  await ctx.sleep(1200);
  gh(push('ccc3'));

  await ctx.waitFor(
    `[...document.querySelectorAll('#log .msg.assistant')].at(-1)?.textContent.includes('Approve it?')`,
    {
      what: 'its answer, a reply',
      timeout: 30_000, // a chat given words just now is given no others for a while
    },
  );

  await ctx.settle();
  await ctx.shot('asks');

  const killed = (await ctx.server.terminals()).filter(term => term.exited === null);

  for (const term of killed) await ctx.server.api(`api/terminals/${term.id}`, { method: 'DELETE' });
  await ctx.waitFor(`!document.querySelector('#resume').hidden`, { what: 'the transcript again' });
  await ctx.settle();
  await ctx.shot('transcript');
  return { foot: await foot() };
}
