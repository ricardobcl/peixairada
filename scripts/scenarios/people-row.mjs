// The people on the chats' PRs (2026-09-29): a row of faces in the status bar until 2026-12-13, rows of the list bar's
// + Filter since (Graphite's). Three chats: one on a PR ana wrote and rui approved, one on a PR rui commented on and eva
// pushed to, one on no PR. GitHub is the fake gh; the faces are data: images, so nothing is fetched. What this checks:
// + Filter's menu holds everyone in the view's PRs — you left out — once each, the newest first, each with how many of
// its chats they are in; a person narrows the list, its counts and the bar's to that person's chats, says so as a chip
// in the bar and ticks their row; another person moves the filter; the choice is a pref; the same person again lets go;
// a filter and a person narrow together, the bar counting what the list shows (the funnel did); a chip's × lets go of
// that alone. Space is not narrowed by the person (2026-12-13; it was from 2026-12-04, while the faces said so), since
// it shows none to let go of, and out of Space the list is still theirs. What only the faces did went with them:
// GitHub's mark folding them, the faces drawn, their place before the fish's lane, and Space's own faces.
import { appendFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { fileURLToPath } from 'node:url';
import { makeFixture, replyLines } from '../fixture.mjs';

const dir = tmpDir('peix-people-');
const file = join(dir, 'prs.json');

const ago = min => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');

const face = (login, fill) => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="${fill}"/></svg>`,
  )}`,
});

const [ana, rui, eva, me] = [
  face('ana', '#2f9e5b'),
  face('rui', '#8250df'),
  face('eva', '#d9a82a'),
  face('me', '#888'),
];

writeFileSync(
  file,
  JSON.stringify({
    'acme/app#1': {
      state: 'OPEN',
      title: 'One',
      createdAt: ago(300),
      headRefOid: 'A',
      author: ana,
      reviews: {
        nodes: [
          { author: rui, state: 'APPROVED', submittedAt: ago(30) },
          { author: me, state: 'COMMENTED', submittedAt: ago(20) },
        ],
      },
      comments: { nodes: [] },
      pushes: { nodes: [] },
      asks: { nodes: [] },
      reviewRequests: { nodes: [] },
    },
    'acme/app#2': {
      state: 'OPEN',
      title: 'Two',
      createdAt: ago(200),
      headRefOid: 'B',
      author: me,
      reviews: { nodes: [] },
      comments: { nodes: [{ author: rui, createdAt: ago(10) }] },
      pushes: { nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: ago(5), actor: eva }] },
      asks: { nodes: [] },
      reviewRequests: { nodes: [] },
    },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: file,
    FAKEGH_VIEWER: 'me',
  },
};

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-people', 'people-repo');
  const now = Date.now();

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'On one',
      prompt: 'look at https://github.com/acme/app/pull/1',
      reply: 'looked',
      at: new Date(now - 60_000),
    },
    {
      cwd,
      title: 'On two',
      prompt: 'look at https://github.com/acme/app/pull/2',
      reply: 'looked',
      at: new Date(now - 120_000),
    },
    { cwd, title: 'On none', prompt: 'no PR here', reply: 'none', at: new Date(now - 180_000) },
  ]);

  // the cards by the fixture's names (a chat on a PR is titled by it once GitHub answers)
  const names = Object.fromEntries(chats.map((chat, index) => [chat.id, ['On one', 'On two', 'On none'][index]]));

  const titles = () =>
    ctx
      .evaluate(`JSON.stringify([...document.querySelectorAll('#slist > .card')].map(c => c.dataset.id))`)
      .then(JSON.parse)
      .then(ids => ids.map(id => names[id]).filter(Boolean));

  // the list's bar: how many, and its chips (the project's, the filter's, the person's), each as kind:words
  const bar = () =>
    ctx
      .evaluate(
        `JSON.stringify({ count: +document.querySelector('#gbar .gbn').textContent, chips: [...document.querySelectorAll('#gbar .gct')].map(b => b.dataset.bar + ':' + b.textContent), ready: +(document.querySelector('#slist > .gsep.lane.ready b')?.textContent || 0) })`,
      )
      .then(JSON.parse); // and the Ready lane's count (the chip's until 2026-10-11, later)

  // + Filter's menu, read (and shot, if named) and shut: its people, each `@login`, the chats they are in and whether
  // the list is theirs
  const people = async shot => {
    await ctx.evaluate(`document.querySelector('#gbar [data-bar="add"]').click()`);

    await ctx.waitFor(
      `document.querySelector('#ctxm').open && document.querySelector('#ctxm')._from === 'gbar-filter'`,
      {
        what: "+ Filter's menu",
      },
    );

    const rows = await ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('#ctxm button')].filter(b => b.firstChild?.textContent.startsWith('@')).map(b => [b.firstChild.textContent, b.querySelector('.cn')?.textContent, b.getAttribute('aria-checked')]))`,
      )
      .then(JSON.parse);

    if (shot) await ctx.shot(shot, { x: 0, y: 0, width: 520, height: 400 });
    await ctx.evaluate(`document.querySelector('#ctxm').close()`);
    await ctx.sleep(200); // past the press that shuts it, so the next opens it again
    return rows;
  };

  // a row of + Filter's menu pressed: a person or a filter
  const choose = async label => {
    await ctx.evaluate(`document.querySelector('#gbar [data-bar="add"]').click()`);
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: "+ Filter's menu" });

    ctx.assert.equal(
      await ctx.evaluate(
        `(b => b ? (b.click(), 'pressed') : 'none')([...document.querySelectorAll('#ctxm button')].find(b => b.firstChild?.textContent === ${JSON.stringify(label)}))`,
      ),
      'pressed',
      `${label} in + Filter's menu`,
    );

    await ctx.sleep(100);
    await ctx.settle();
  };

  // a chip's × in the bar
  const letGo = async kind => {
    await ctx.evaluate(`document.querySelector('#gbar .gcx[data-x="${kind}"]').click()`);
    await ctx.sleep(100);
    await ctx.settle();
  };

  // narrowed to the folder, so the fixture's own chats (and their PRs) stay out of it
  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 5`, {
    what: "the three chats and the fixture's two",
  });

  await ctx.key('KeyP');

  await ctx.evaluate(
    `(() => { const q = document.querySelector('#pickq'); q.value = 'people-repo'; q.dispatchEvent(new Event('input', { bubbles: true })); q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`,
  );

  await ctx.waitFor(
    `document.querySelectorAll('#slist > .card').length === 3 && ${JSON.stringify(chats.map(chat => chat.id))}.every(id => (window.peix.session(id)?.prs || []).every(pr => pr.people))`,
    { what: "the folder's chats, and the people on their PRs", timeout: 10_000 },
  );

  await ctx.settle();

  // everyone in the view's PRs, you left out, the newest first, each with how many of its chats they are in
  out.people = await people('menu');

  ctx.assert.deepEqual(
    out.people,
    [
      ['@eva', '1', 'false'],
      ['@rui', '2', 'false'],
      ['@ana', '1', 'false'],
    ],
    `everyone in the view's PRs, you left out, the newest first: ${JSON.stringify(out.people)}`,
  );

  out.all = { ...(await bar()), titles: await titles() };
  ctx.assert.equal(out.all.count, 3, 'the bar counts the three');

  // rui chosen: the list, its counts and the bar's narrowed to rui's chats, rui's chip in the bar, rui's row ticked
  await choose('@rui');
  await ctx.waitFor(`window.peix.state().person === 'rui'`, { what: 'rui chosen' });
  out.rui = { ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    out.rui,
    { count: 2, chips: ['project:people-repo', 'person:@rui'], ready: 2, titles: ['On one', 'On two'] },
    `rui is in both PRs: those two chats, counted, his chip: ${JSON.stringify(out.rui)}`,
  );

  ctx.assert.deepEqual(
    (await people()).map(row => row[2]),
    ['false', 'true', 'false'],
    "rui's row ticked",
  );

  await ctx.shot('rui', { x: 0, y: 0, width: 520, height: 400 });

  // another person moves the filter
  await choose('@ana');
  out.ana = { ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.ana.chips, out.ana.titles, out.ana.ready, out.ana.count],
    [['project:people-repo', 'person:@ana'], ['On one'], 1, 1],
    `another person moves the filter: ${JSON.stringify(out.ana)}`,
  );

  ctx.assert.equal((await ctx.peix('prefs()')).person, 'ana', 'and it is a pref');

  // the same person again in the menu lets go
  await choose('@ana');
  out.back = { ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.back.chips, out.back.titles.length, out.back.ready, out.back.count],
    [['project:people-repo'], 3, 3, 3],
    'the same person again: every chat',
  );

  // the bar counts what the list shows (the funnel did, 2026-10-14): a filter, and a person on top of it. What the filter
  // keeps is a new reply on two, whose PR rui commented on; a PR at your move was it till 2026-11-25.
  const two = chats[1];

  appendFileSync(
    two.file,
    `${replyLines({ id: two.id, cwd: two.cwd, text: 'Done, have a look.', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`window.peix.session('${two.id}')?.lastReplyAt > new Date(Date.now() - 15000).toISOString()`, {
    what: 'the new reply on two',
  });

  await choose('New replies');
  out.replied = { ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.replied.count, out.replied.titles, out.replied.chips],
    [1, ['On two'], ['project:people-repo', 'filter:New replies']],
    `New replies: On two's, counted: ${JSON.stringify(out.replied)}`,
  );

  await choose('@rui');
  out.repliedRui = { ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.repliedRui.count, out.repliedRui.titles, out.repliedRui.chips],
    [1, ['On two'], ['project:people-repo', 'filter:New replies', 'person:@rui']],
    `…and rui on top of it: his chat with the reply alone: ${JSON.stringify(out.repliedRui)}`,
  );

  // a chip's × lets go of that alone: the filter's, rui's two chats; then rui's, every chat
  await letGo('filter');
  out.ruiAgain = { ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.ruiAgain.count, [...out.ruiAgain.titles].sort(), out.ruiAgain.chips], // by name: two's new reply moved it up
    [2, ['On one', 'On two'], ['project:people-repo', 'person:@rui']],
    `the filter's ×: rui's chats: ${JSON.stringify(out.ruiAgain)}`,
  );

  await letGo('person');

  ctx.assert.deepEqual(
    [(await titles()).length, (await ctx.peix('prefs()')).person],
    [3, null],
    "rui's ×: every chat, no one chosen",
  );

  // Space (2026-12-13): every node, whoever is chosen — the person is the list's, its chip on the list's bar, and Space
  // shows none; so is the project (2026-12-14), the fixture's two chats elsewhere nodes too — and out of Space the list
  // is still theirs.
  const nodes = () =>
    ctx
      .evaluate(`JSON.stringify([...document.querySelectorAll('#spgrid .spt')].map(node => node.dataset.id))`)
      .then(JSON.parse)
      .then(ids =>
        ids
          .map(id => names[id])
          .filter(Boolean)
          .sort(),
      ); // by name: two's new reply moved it up

  await choose('@rui');
  await ctx.key('KeyX');

  await ctx.waitFor(
    `document.querySelector('#main').classList.contains('space') && document.querySelectorAll('#spgrid .spt').length === 5`,
    { what: 'Space, every node' },
  );

  out.spaceRui = { nodes: await nodes(), space: await ctx.peix('prefs().space') };

  ctx.assert.deepEqual(
    out.spaceRui,
    { nodes: ['On none', 'On one', 'On two'], space: true },
    `rui does not narrow Space, Space kept: ${JSON.stringify(out.spaceRui)}`,
  );

  await ctx.shot('space-rui');
  await ctx.key('KeyX');
  await ctx.waitFor(`!document.querySelector('#main').classList.contains('space')`, { what: 'the list again' });
  await ctx.settle();
  out.listAgain = { ...(await bar()), titles: [...(await titles())].sort() };

  ctx.assert.deepEqual(
    [out.listAgain.chips, out.listAgain.titles],
    [
      ['project:people-repo', 'person:@rui'],
      ['On one', 'On two'],
    ],
    `the list, still narrowed to rui: ${JSON.stringify(out.listAgain)}`,
  );

  return out;
}
