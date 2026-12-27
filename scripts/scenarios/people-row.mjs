// The people on the chats' PRs (2026-09-29): a row of faces in the status bar (away for a day, 2026-12-13), and rows of
// the list bar's + Filter. Three chats: one on a PR ana wrote and rui approved, one on a PR rui commented on and eva
// pushed to, one on no PR. GitHub is the fake gh; the faces are data: images, so nothing is fetched. What this checks:
// the faces are folded behind GitHub's mark to begin with, and the mark unfolds them, a pref; the row holds everyone in
// the view's PRs — you left out — once each, the newest first, after the bar's left segments and before the fish's lane;
// a face narrows the list, its counts and the bar's to that person's chats, is pressed and ringed, and has its chip on
// the list's bar; folded, the face the list is narrowed to stays in sight; another face moves the filter, the same face
// again lets go, and folded the fish's lane takes the faces' room, the mark where it was. + Filter's menu holds the same
// people, each with how many of its chats they are in, and a row there presses the face; a filter and a person narrow
// together, the bar counting what the list shows; a chip's × lets go of that alone. Space is not narrowed by the person
// (2026-12-13), nor by the project: the faces are the list's, away while Space, Skills or Loops has its place, and
// back with the list, still theirs.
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

  // the faces in the status bar: folded or not, GitHub's mark and what it says of the fold, every face and the ones in
  // sight, the one pressed starred
  const faces = () =>
    ctx
      .evaluate(
        `JSON.stringify((box => { const said = button => button.dataset.login + (button.getAttribute('aria-pressed') === 'true' ? '*' : ''); const all = [...box.querySelectorAll('button[data-login]')]; return { hidden: box.hidden, on: box.classList.contains('on'), folded: box.classList.contains('compact'), github: !!box.querySelector('.pgh svg path[d^="M8 0C3.58"]'), expanded: box.querySelector('.pgh')?.getAttribute('aria-expanded') ?? null, all: all.map(said), shown: all.filter(button => button.getClientRects().length).map(said) }; })(document.querySelector('#sbPeople')))`,
      )
      .then(JSON.parse);

  // the faces in sight, once the fold's fade is over
  const seen = async (want, what) => {
    await ctx.waitFor(
      `JSON.stringify([...document.querySelectorAll('#sbPeople button[data-login]')].filter(button => button.getClientRects().length).map(button => button.dataset.login)) === ${JSON.stringify(JSON.stringify(want))}`,
      { what },
    );

    await ctx.settle();
  };

  const click = async login => {
    await ctx.evaluate(`document.querySelector('#sbPeople button[data-login="${login}"]').click()`);
    await ctx.sleep(100);
    await ctx.settle();
  };

  const mark = () => ctx.evaluate(`document.querySelector('#sbPeople .pgh').click()`);
  const FOOT = { x: 0, y: 853, width: 900, height: 60 };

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

  // GitHub's mark heads the faces and folds them: folded to begin with — the mark alone, no face in sight — and the
  // mark unfolds them, a pref
  out.folded = await faces();

  ctx.assert.deepEqual(
    [out.folded.hidden, out.folded.folded, out.folded.github, out.folded.expanded, out.folded.shown],
    [false, true, true, 'false', []],
    `folded to begin with: ${JSON.stringify(out.folded)}`,
  );

  await ctx.shot('folded', FOOT);
  await mark();
  await seen(['eva', 'rui', 'ana'], 'the mark unfolds them: everyone, you left out, the newest first');
  out.unfolded = await faces();

  ctx.assert.deepEqual(
    [out.unfolded.folded, out.unfolded.expanded, out.unfolded.on],
    [false, 'true', false],
    `unfolded, no one chosen: ${JSON.stringify(out.unfolded)}`,
  );

  ctx.assert.equal(await ctx.peix('prefs().peopleCompact'), false, 'and it is a pref');

  ctx.assert.equal(
    await ctx.evaluate(
      `(img => img.complete && img.naturalWidth > 0 && img.alt)(document.querySelector('#sbPeople img'))`,
    ),
    'eva',
    'their faces, each named for a reader',
  );

  // in the status bar, after the left's segments and before the fish's lane, which takes the bar's free room
  out.docked = await ctx
    .evaluate(
      `JSON.stringify((box => { const at = box.getBoundingClientRect(), fish = document.querySelector('#sbSwim').getBoundingClientRect(), left = document.querySelector('#sbLeft').getBoundingClientRect(); return { inBar: box.parentElement.id, placed: at.left >= left.right - 1 && at.right <= fish.left + 1 && fish.width > 200 }; })(document.querySelector('#sbPeople')))`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.docked,
    { inBar: 'sbar', placed: true },
    `before the fish's wide lane: ${JSON.stringify(out.docked)}`,
  );

  await ctx.shot('all', FOOT);

  // a face narrows the list, its counts and the bar's; it is pressed, the others dimmed, and the list's bar has its chip
  // — on the nodes that were there, so the ring eases on and no face blinks
  await ctx.evaluate(`document.querySelector('#sbPeople button[data-login="ana"]').dataset.was = 'here'`);
  await click('rui');
  await ctx.waitFor(`window.peix.state().person === 'rui'`, { what: 'rui chosen' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#sbPeople button[data-login="ana"]').dataset.was`),
    'here',
    'a click keeps the faces’ nodes',
  );

  out.face = { ...(await faces()), ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.face.on, out.face.all, out.face.count, out.face.chips, out.face.ready, out.face.titles],
    [true, ['eva', 'rui*', 'ana'], 2, ['project:people-repo', 'person:@rui'], 2, ['On one', 'On two']],
    `rui is in both PRs: those two chats, counted, his face pressed and his chip: ${JSON.stringify(out.face)}`,
  );

  ctx.assert.equal(
    (await ctx.evaluate(`getComputedStyle(document.querySelector('#sbPeople button[data-login="rui"]')).boxShadow`)) !==
      'none',
    true,
    'his face ringed',
  );

  await ctx.shot('rui-face', FOOT);

  // folded while narrowed: the face the list is narrowed to stays in sight, the list still narrowed; unfolded again
  await mark();
  await seen(['rui'], "folded, rui's face kept");
  ctx.assert.deepEqual(await titles(), ['On one', 'On two'], 'the list still his');
  await ctx.shot('folded-rui', FOOT);
  await mark();
  await seen(['eva', 'rui', 'ana'], 'the mark again: every face');

  // another face moves the filter; the same face again lets go
  await click('ana');
  out.anaFace = { ...(await faces()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.anaFace.all, out.anaFace.titles],
    [['eva', 'rui', 'ana*'], ['On one']],
    `another face moves the filter: ${JSON.stringify(out.anaFace)}`,
  );

  await click('ana');
  out.noFace = { ...(await faces()), ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.noFace.on, out.noFace.all, out.noFace.chips, out.noFace.titles.length, (await ctx.peix('prefs()')).person],
    [false, ['eva', 'rui', 'ana'], ['project:people-repo'], 3, null],
    `the same face again: every chat: ${JSON.stringify(out.noFace)}`,
  );

  // folded, the faces' room is the fish's: the lane grows by it, the mark alone before it — and the mark stays put
  const lane = () => ctx.evaluate(`Math.round(document.querySelector('#sbSwim').getBoundingClientRect().width)`);
  const at = () => ctx.evaluate(`Math.round(document.querySelector('#sbPeople .pgh').getBoundingClientRect().left)`);
  const wide = await lane();
  const was = await at();

  await mark();
  await seen([], 'folded: no face');

  out.barFolded = {
    lane: [wide, await lane()],
    mark: [was, await at()],
    people: await ctx.evaluate(`Math.round(document.querySelector('#sbPeople').getBoundingClientRect().width)`),
  };

  ctx.assert.ok(
    out.barFolded.lane[1] >= out.barFolded.lane[0] + 3 * 18 && out.barFolded.people < 50,
    `the fish takes the faces' room: ${JSON.stringify(out.barFolded)}`,
  );

  ctx.assert.equal(out.barFolded.mark[1], out.barFolded.mark[0], "GitHub's mark where it was");
  await mark();
  await seen(['eva', 'rui', 'ana'], 'unfolded for what follows');

  // + Filter's menu: the same people, you left out, the newest first, each with how many of its chats they are in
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

  ctx.assert.deepEqual(
    (await faces()).all,
    ['eva', 'rui*', 'ana'],
    'and his face pressed: the menu and the faces agree',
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
    [1, ['On two'], ['project:people-repo', 'filter:Replies']],
    `New replies: On two's, counted: ${JSON.stringify(out.replied)}`,
  );

  await choose('@rui');
  out.repliedRui = { ...(await bar()), titles: await titles() };

  ctx.assert.deepEqual(
    [out.repliedRui.count, out.repliedRui.titles, out.repliedRui.chips],
    [1, ['On two'], ['project:people-repo', 'filter:Replies', 'person:@rui']],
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

  // the menu offers whom the list can be narrowed to: nobody of a folded lane, and a filter's own, folded or not
  const ready = `document.querySelector('#slist > .gsep.lane[data-lane="ready"]')`;

  await ctx.evaluate(`${ready}.click()`);
  await ctx.waitFor(`${ready}.classList.contains('shut')`, { what: 'the lane folded' });
  ctx.assert.deepEqual(await people(), [], 'no one of a folded lane');
  await choose('New replies');
  ctx.assert.deepEqual((await people()).map(([login]) => login).sort(), ['@eva', '@rui'], 'the filter’s own');
  await letGo('filter');
  await ctx.evaluate(`${ready}.click()`);
  await ctx.waitFor(`!${ready}.classList.contains('shut')`, { what: 'the lane open again' });
  ctx.assert.equal((await people()).length, 3, 'and everyone again');

  // Space (2026-12-13): every node, whoever is chosen — the person is the list's, and so is the project (2026-12-14),
  // the fixture's two chats elsewhere nodes too. The faces are the list's as its bar is: away while Space has its place,
  // and out of Space they are back, the list still theirs.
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

  const inSight = () => ctx.evaluate(`getComputedStyle(document.querySelector('#sbPeople')).display !== 'none'`);

  await click('rui');
  ctx.assert.equal(await inSight(), true, 'the faces in sight beside the list');
  await ctx.key('KeyX');

  await ctx.waitFor(
    `document.querySelector('#main').classList.contains('space') && document.querySelectorAll('#spgrid .spt').length === 5`,
    { what: 'Space, every node' },
  );

  out.spaceRui = { nodes: await nodes(), space: await ctx.peix('prefs().space'), faces: await inSight() };

  ctx.assert.deepEqual(
    out.spaceRui,
    { nodes: ['On none', 'On one', 'On two'], space: true, faces: false },
    `rui does not narrow Space, Space kept, the faces away with the list: ${JSON.stringify(out.spaceRui)}`,
  );

  await ctx.shot('space-rui');
  await ctx.key('KeyX');
  await ctx.waitFor(`!document.querySelector('#main').classList.contains('space')`, { what: 'the list again' });
  await ctx.settle();

  out.listAgain = {
    ...(await faces()),
    ...(await bar()),
    titles: [...(await titles())].sort(),
    faces: await inSight(),
  };

  ctx.assert.deepEqual(
    [out.listAgain.faces, out.listAgain.all, out.listAgain.chips, out.listAgain.titles],
    [true, ['eva', 'rui*', 'ana'], ['project:people-repo', 'person:@rui'], ['On one', 'On two']],
    `the list, still narrowed to rui, his face pressed: ${JSON.stringify(out.listAgain)}`,
  );

  // Skills has the list's place too: the faces away, and back with the list. Loops stands beside it, and them (2026-12-24)
  for (const { press, place, beside } of [
    { press: () => ctx.key('KeyA'), place: 'skills', beside: false },
    { press: () => ctx.evaluate('window.peix.loops()'), place: 'loops', beside: true },
  ]) {
    await press();
    await ctx.waitFor(`document.querySelector('#main').classList.contains('${place}')`, { what: place });
    ctx.assert.equal(await inSight(), beside, `the faces with ${place}`);
    await press();
    await ctx.waitFor(`!document.querySelector('#main').classList.contains('${place}')`, { what: 'the list back' });
    ctx.assert.equal(await inSight(), true, 'and the faces with it');
  }

  return out;
}
