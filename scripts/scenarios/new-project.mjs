// ⌥⌘N's project step since 2026-09-21: the board's own projects, then every folder under the org's directory that
// is on none of them — a worktree aside (2026-10-09), unless typed by its whole name —, then ＋ clone <org>/<name> for
// a name that is neither — the way a repo you have never opened here becomes a chat. The clone itself is
// `gh repo clone` over the network, so the POST is stubbed; what this checks is the rows that are offered, and that
// choosing either of the new ones carries on into the new-chat flow in the right folder.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

// meta is read when this module is imported, and the server starts with it — so the folders are made here, not in
// the scenario body, and the server sees them from its first answer.
const ORG_DIR = tmpDir('peix-org-');

for (const folder of ['alpha-service', 'ledger-service', 'widgets-api']) {
  mkdirSync(join(ORG_DIR, folder, '.git'), { recursive: true });
}

mkdirSync(join(ORG_DIR, 'widgets-api-fix')); // `git worktree add ../widgets-api-fix`: a .git file naming the repo's worktrees/

writeFileSync(
  join(ORG_DIR, 'widgets-api-fix', '.git'),
  `gitdir: ${join(ORG_DIR, 'widgets-api', '.git', 'worktrees', 'widgets-api-fix')}\n`,
);

// At real speed: at the tests' 10×, a picker opened again while it shuts now and then has no box for a moment in Chrome,
// and takes no keys (2026-12-27)
export const meta = { server: true, realMotion: true, fixture: 'auto', env: { ORG_DIR, ORG: 'acme' } };

const type = (ctx, text) => ctx.fill('#pickq', text);

const enter = ctx =>
  ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

// Each row as it reads: the name without the path badge, what the badge says, the tail column, and its kind.
const rows = ctx =>
  ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].map(r => { const n = r.querySelector('.n').cloneNode(true); const cur = n.querySelector('.cur'); const path = cur?.textContent || ''; cur?.remove(); return { name: n.textContent, path, tail: r.querySelector('.t')?.textContent || '', kind: r.classList.contains('clone') ? 'clone' : r.classList.contains('folder') ? 'folder' : 'project', sel: r.classList.contains('sel') }; })`,
  );

export default async function (ctx) {
  const out = {};

  await ctx.waitFor(`window.peix.sessions().length > 0`, { what: 'the fixture chats on the board' });

  // Nothing may be spawned or cloned for real: the launchers are answered empty, the clone hands back the folder it
  // would have made, and a new chat is recorded and refused.
  await ctx.evaluate(`window.__posts = []; window.__cloned = []; const real = window.fetch; window.fetch = (u, o) => {
    const s = String(u);
    if (s.startsWith('/api/launchers')) return Promise.resolve({ ok: true, status: 200, json: async () => ({ launchers: [] }) });
    if (s === '/api/clone' && o?.method === 'POST') { const b = JSON.parse(o.body); window.__cloned.push(b.name); return Promise.resolve({ ok: true, status: 200, json: async () => ({ cwd: ${JSON.stringify(ORG_DIR)} + '/' + b.name, cloned: true }) }); }
    if (s === '/api/terminals' && o?.method === 'POST') { window.__posts.push(JSON.parse(o.body)); return Promise.resolve({ ok: false, status: 500, json: async () => ({ error: 'stubbed' }) }); }
    return real(u, o); }`);

  // ---- the step holds the board's projects and the org's folders ----
  await ctx.key('KeyN');

  await ctx.waitFor(`document.querySelector('#pickq').placeholder.startsWith('New chat —')`, {
    what: '⌥⌘N on the projects',
  });

  await ctx.waitFor(`[...document.querySelectorAll('#picklist .pkrow.folder')].length === 3`, {
    what: "the org's three folders, once the server has answered",
  });

  out.hint = await ctx.evaluate(`document.querySelector('#pickq').placeholder`);
  out.rows = await rows(ctx);
  await ctx.shot('new-chat-projects-and-folders');

  ctx.assert.ok(
    out.hint.includes(`a folder in ${ORG_DIR}`) && out.hint.includes('clone from acme'),
    `the box says what the step now takes, the directory named: ${out.hint}`,
  );

  const kinds = out.rows.map(row => row.kind);

  ctx.assert.deepEqual(
    [...new Set(kinds)],
    ['project', 'folder'],
    "the board's projects first, the org's folders after them",
  );

  ctx.assert.deepEqual(
    out.rows.filter(row => row.kind === 'folder').map(row => row.name),
    ['alpha-service', 'ledger-service', 'widgets-api'],
    'the worktree beside widgets-api is not offered',
  );

  ctx.assert.ok(
    out.rows.find(row => row.name === 'alpha-service').path.startsWith('/'),
    'a folder row shows where it is',
  );

  // ---- typing ranks them with everything else, and a name that is none of them offers the clone ----
  await type(ctx, 'ledger');
  out.ledger = await rows(ctx);
  ctx.assert.equal(out.ledger[0].name, 'ledger-service', 'the folder the query matches leads');
  ctx.assert.ok(out.ledger[0].sel, '…and is the selection');
  await type(ctx, 'alpha-service');

  ctx.assert.equal(
    (await rows(ctx)).filter(row => row.kind === 'clone').length,
    0,
    'a name that is a folder here is not offered as a clone',
  );

  await type(ctx, 'widgets-api-');

  ctx.assert.ok(
    !(await rows(ctx)).some(row => row.name === 'widgets-api-fix'),
    'a worktree is not found by part of its name',
  );

  await type(ctx, 'widgets-api-fix');
  out.worktree = await rows(ctx);

  ctx.assert.deepEqual(
    out.worktree.map(row => [row.kind, row.name]),
    [['folder', 'widgets-api-fix']],
    'by its whole name it is offered as itself, not as a clone',
  );

  await type(ctx, 'brand-new-thing');
  out.clone = await rows(ctx);
  await ctx.shot('new-chat-clone-row');

  ctx.assert.deepEqual(
    out.clone.map(row => row.kind),
    ['clone'],
    'nothing matches: the clone row is the whole list',
  );

  ctx.assert.ok(
    out.clone[0].name.includes('acme/brand-new-thing'),
    `the row names the repo it would clone: ${out.clone[0].name}`,
  );

  ctx.assert.equal(out.clone[0].path, `into ${ORG_DIR}`, 'and the directory it would land in');
  ctx.assert.ok(out.clone[0].sel, 'the clone row is what ⏎ takes');

  // ---- ⏎ on it: the clone, then the chats step of what it cloned — empty but for ＋ new chat — and ⏎ again ----
  await enter(ctx);

  await ctx.waitFor(`document.querySelector('#pickq').placeholder.startsWith('brand-new-thing —')`, {
    what: "the cloned folder's chats step",
  });

  ctx.assert.deepEqual(
    await rows(ctx).then(listed => listed.map(row => row.name)),
    ['＋ new chat'],
    'a fresh clone has no chats: ＋ is the whole list (2026-09-22)',
  );

  await enter(ctx);
  await ctx.waitFor(`window.__posts.length === 1`, { what: 'the new chat in the cloned folder' });
  out.cloned = await ctx.evaluate(`window.__cloned`);
  out.afterClone = await ctx.evaluate(`window.__posts[0]`);
  ctx.assert.deepEqual(out.cloned, ['brand-new-thing'], 'the clone was asked for by name');
  ctx.assert.equal(out.afterClone.cwd, join(ORG_DIR, 'brand-new-thing'), 'and the chat starts in what came back');

  // ---- a folder that is already there: the same flow, no clone ----
  await ctx.key('KeyN');

  await ctx.waitFor(
    `document.querySelector('#pick').open && document.querySelector('#pickq').placeholder.startsWith('New chat —')`,
    { what: '⌥⌘N again' },
  );

  await type(ctx, 'alpha-service');
  await enter(ctx);

  await ctx.waitFor(`document.querySelector('#pickq').placeholder.startsWith('alpha-service —')`, {
    what: "the folder's chats step",
  });

  await enter(ctx);
  await ctx.waitFor(`window.__posts.length === 2`, { what: 'the new chat in the folder' });
  out.afterFolder = await ctx.evaluate(`window.__posts[1]`);

  ctx.assert.equal(
    out.afterFolder.cwd,
    join(ORG_DIR, 'alpha-service'),
    'a folder with no chats offers ＋ new chat, and ⏎ starts one in it',
  );

  ctx.assert.deepEqual(await ctx.evaluate(`window.__cloned`), ['brand-new-thing'], 'and nothing else was cloned');

  // ---- ✕ takes a row off the board, and the cog is the way back (2026-09-22) ----
  await ctx.key('KeyN');

  await ctx.waitFor(`[...document.querySelectorAll('#picklist .pkrow.folder')].length === 3`, {
    what: "the org's three folders again (nothing spawned, so none of them has a chat)",
  });

  out.beforeHide = (await rows(ctx)).map(row => row.name);

  // ⇥ from the box never lands on a row's ✕: it shows under the pointer or on the row selected alone
  for (let step = 0; step < 4; step++) {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    }

    ctx.assert.equal(await ctx.evaluate(`document.activeElement.matches('.pkx, .pked, .pkpin')`), false, 'no ✕');
  }

  await ctx.evaluate(`document.querySelector('#picklist .pkrow.folder .pkx').click()`);

  await ctx.waitFor(`[...document.querySelectorAll('#picklist .pkrow.folder')].length === 2`, {
    what: 'the row gone from the list',
  });

  ctx.assert.equal(await ctx.evaluate(`document.activeElement.id`), 'pickq', 'the box has the keys after it');
  out.afterHide = (await rows(ctx)).map(row => row.name);
  out.hidden = await ctx.peix('state().hidden');
  await ctx.shot('hidden-row');
  ctx.assert.equal(out.beforeHide.length - out.afterHide.length, 1, '✕ takes the row out of the step');

  ctx.assert.deepEqual(
    out.hidden.map(path => path.split('/').pop()),
    ['alpha-service'],
    'and the board remembers which one by its folder',
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#pick').open`),
    true,
    '…without choosing the row it sat on',
  );

  await ctx.evaluate(`document.querySelector('#pick').close()`);
  // the server kept it: a fresh page finds the same list, and the column has no such project
  await ctx.reload();
  await ctx.waitFor(`window.peix.state().sessions > 0`, { what: 'the board again' });
  out.kept = await ctx.peix('state().hidden');
  ctx.assert.deepEqual(out.kept, out.hidden, "the hidden list survives a reload — it is the server's");
  out.cog = await ctx.evaluate(`[...document.querySelectorAll('#hidden .hrow')].map(r => r.textContent)`);
  ctx.assert.equal(out.cog.length, 1, 'the cog lists what is hidden');
  ctx.assert.ok(out.cog[0].includes('alpha-service'), `…by name: ${out.cog[0]}`);
  await ctx.cmd('Comma');
  await ctx.settle();
  await ctx.shot('cog-hidden');
  await ctx.evaluate(`document.querySelector('#hidden button').click()`);
  await ctx.waitFor(`window.peix.state().hidden.length === 0`, { what: 'the row put back' });
  await ctx.cmd('Comma'); // the settings are modal: closed for ⌥⌘N
  await ctx.key('KeyN');

  await ctx.waitFor(`[...document.querySelectorAll('#picklist .pkrow.folder')].length === 3`, {
    what: 'and the folder offered again',
  });

  await ctx.evaluate(`document.querySelector('#pick').close()`);
  return out;
}
