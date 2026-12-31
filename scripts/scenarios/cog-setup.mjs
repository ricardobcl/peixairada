// The cog's setup (2026-09-28): what had been written into the page and the server for one Mac, set from the
// popover — a folder of repos and its org, ⌥⌘O's project, a colour per project (a short name too, until 2026-10-25) — and the switch
// that is this browser's (⌥ as Meta; fold code and how a date is written were beside it for a day, 2026-09-28). Each is set the way a hand would, a
// box and its change, and read back from the server's word and from what it paints: the folders ⌥⌘N offers, the
// crystal ball, a card's colour, the day lines. A folder that is not there is refused beside the box, and stays typed
// there, marked, through what else is saved and drawn, until it is mended; so do Jira's site and email.
import { mkdirSync, realpathSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpDir, waitFor as until } from '../../lib/testserver.mjs';

const ROOT = realpathSync(tmpDir('peix-repos-'));

for (const folder of ['alpha', 'beta']) mkdirSync(join(ROOT, folder), { recursive: true });
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};

  // the checkout is its repo's project when the suite runs from a worktree of it (2026-10-13)
  const [two, plain] = ctx.fixture.chats;
  const repo = basename(two.cwd.replace(/\/\.claude\/worktrees\/[^/]+(?:\/.*)?$/, ''));
  const tmp = basename(plain.cwd);

  const cfg = () => ctx.server.api('api/config').then(response => response.body);

  /** A box in the setup, set and changed as typing and leaving it would. */
  const set = (sel, value) =>
    ctx.evaluate(
      `(() => { const x = document.querySelector('#setup ${sel}'); x.value = ${JSON.stringify(value)}; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); })()`,
    );

  const cardOf = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;

  // the settings: a modal dialog since 2026-09-28 (⌘, or the chat header's ···), the setup on a pane of its own (Projects;
  // the sidebar's since 2026-10-16 — settings-panes.mjs has the rest of it)
  const openSetup = async () => {
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
    await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="setup"]').click()`);
    await ctx.settle();
  };

  await openSetup();

  out.popover =
    await ctx.evaluate(`(r => ({ modal: document.querySelector('#settings').matches(':modal'), tabs: [...document.querySelectorAll('#settings .stabs button')].map(b => b.textContent),
    shown: [...document.querySelectorAll('#settings .spane')].filter(p => !p.hidden).map(p => p.dataset.tab),
    centred: Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 2, fits: r.bottom <= innerHeight && r.right <= innerWidth }))(document.querySelector('#settings').getBoundingClientRect())`);

  ctx.assert.deepEqual(
    [out.popover.modal, out.popover.tabs, out.popover.shown],
    [
      true,
      [
        'General',
        'Appearance',
        'Chat list',
        'Space',
        'Terminal',
        'Projects',
        'Jira',
        'Slack',
        'PRs',
        'Chat',
        'Lunch',
        'Usage',
        'Loops',
        'Plugins',
        'Experimental',
        'Updates & access',
        'About',
      ],
      ['setup'],
    ],
    "a modal of seventeen panes (the chat's since 2026-10-17, lunch's since 2026-10-18, Space's since 2026-11-18, Usage's, Loops', PRs' since 2026-12-14, About's since 2026-12-16, Plugins' since 2026-12-19, Slack's since 2026-12-24, Experimental since 2026-12-31), the setup in front",
  );

  ctx.assert.ok(
    out.popover.centred && out.popover.fits,
    `centred, and inside the window: ${JSON.stringify(out.popover)}`,
  );

  await ctx.shot('popover');

  // ---- a folder of repos, then its org: ⌥⌘N offers its folders, and ＋ clone names the org ----
  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#setup .srow.root:not(.add)').length`),
    1,
    "the test server's own root, from the environment",
  );

  await set('.srow.root.add .sdir', ROOT);

  await ctx.waitFor(`document.querySelectorAll('#setup .srow.root:not(.add)').length === 2`, {
    what: 'the new root, saved and drawn',
  });

  await set('.srow.root[data-i="1"] .sorg', 'acme');
  await until(async () => (await cfg()).roots[1]?.org === 'acme', { what: 'its org saved' });
  out.roots = (await cfg()).roots;
  ctx.assert.deepEqual(out.roots[1], { dir: ROOT, org: 'acme' });
  await ctx.cmd('Comma'); // a modal takes the keys: close it for ⌥⌘N
  await ctx.key('KeyN');

  await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow.folder .n')].map(n => n.firstChild.textContent).join() === 'alpha,beta'`,
    { what: "the root's two folders in ⌥⌘N" },
  );

  await ctx.fill('#pickq', 'gamma');

  // the folders known from before stand there first, and the org comes with the server's answer
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.clone')`, { what: 'a row to clone it' });

  out.clone = await ctx.evaluate(`[...document.querySelectorAll('#picklist .pkrow.clone .n')].map(n => n.textContent)`);

  ctx.assert.deepEqual(
    out.clone,
    [`＋ clone acme/gammainto ${ROOT.replace(/^\/Users\/[^/]+/, '~')}`],
    'one clone row, for the one root with an org',
  );

  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // ---- a folder that is not there: refused beside the box, the words kept in it (2026-12-26) ----
  await openSetup();
  await set('.srow.root.add .sdir', join(ROOT, 'nope'));

  await ctx.waitFor(`document.querySelector('.note.err')?.textContent.includes('not a folder here')`, {
    what: 'the refusal, said',
  });

  ctx.assert.equal((await cfg()).roots.length, 2, 'nothing saved');
  await ctx.evaluate(`document.activeElement?.blur()`);

  /** A box of the setup as it stands: its words, and whether they are marked as refused. */
  const box = sel =>
    ctx.evaluate(
      `(field => field && [field.value, field.getAttribute('aria-invalid'), field.dataset.tip ?? field.title])(document.querySelector('${sel}'))`,
    );

  const adding = '#setup .srow.root.add .sdir';
  const refusal = `Not saved: ${join(ROOT, 'nope')} is not a folder here`;

  ctx.assert.deepEqual(
    await box(adding),
    [join(ROOT, 'nope'), 'true', refusal],
    'the typed folder still there, marked',
  );

  await ctx.shot('refused');

  // the org of another folder is saved past it, and the pane drawn anew keeps it
  await set('.srow.root[data-i="1"] .sorg', 'acme-two');
  await until(async () => (await cfg()).roots[1]?.org === 'acme-two', { what: 'another row saved' });

  await ctx.waitFor(`document.querySelector('#setup')._drawn.includes('acme-two')`, { what: 'the pane drawn anew' });
  ctx.assert.deepEqual(await box(adding), [join(ROOT, 'nope'), 'true', refusal], 'kept through another save');

  // …and an edit of the file, by hand or in another window
  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      roots: (await cfg()).roots.map((root, index) => (index ? { ...root, org: 'acme' } : root)),
    }),
  });

  await ctx.waitFor(`document.querySelector('#setup .srow.root[data-i="1"] .sorg').value === 'acme'`, {
    what: 'the news drawn',
  });

  ctx.assert.deepEqual(await box(adding), [join(ROOT, 'nope'), 'true', refusal], 'kept through a stream’s update');

  // mended, it is taken, and the row is a new one
  mkdirSync(join(ROOT, 'nope-not'));
  await set('.srow.root.add .sdir', join(ROOT, 'nope-not'));
  await until(async () => (await cfg()).roots.length === 3, { what: 'the mended folder saved' });

  await ctx.waitFor(
    `document.querySelectorAll('#setup .srow.root:not(.add)').length === 3 && !document.querySelector('#setup [data-typed]')`,
    { what: 'and drawn' },
  );

  ctx.assert.deepEqual(await box(adding), ['', null, ''], 'the add row empty again');
  await ctx.evaluate(`document.querySelector('#setup .srow.root[data-i="2"] .sdel').click()`);
  await until(async () => (await cfg()).roots.length === 2, { what: 'forgotten again' });

  // ---- Jira's two boxes: a refusal keeps both, and one emptied alone says what to do ----
  const jira = (sel, value) =>
    ctx.evaluate(
      `(field => { field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#jiraSet ${sel}'))`,
    );

  const jiraBoxes = async () => [
    (await box('#jiraSet .sjsite')).slice(0, 2),
    (await box('#jiraSet .sjmail')).slice(0, 2),
  ];

  await jira('.sjsite', 'not a site');
  await jira('.sjmail', 'you@acme.com');

  await ctx.waitFor(`document.querySelector('.note.err')?.textContent.includes('is not a Jira site')`, {
    what: 'the site refused',
  });

  out.jira = await jiraBoxes();
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="jira"]').click()`);
  await ctx.settle();
  await ctx.shot('jira-refused');

  ctx.assert.deepEqual(
    out.jira,
    [
      ['not a site', 'true'],
      ['you@acme.com', null],
    ],
    'both kept, the one it is about marked',
  );

  await jira('.sjsite', ctx.server.url);
  await until(async () => (await cfg()).jira?.email === 'you@acme.com', { what: 'the site mended and saved' });
  await ctx.waitFor(`!document.querySelector('#jiraSet [data-typed]')`, { what: 'and drawn' });
  await jira('.sjsite', '');

  await ctx.waitFor(`document.querySelector('.note.err')?.textContent.includes('empty both to take Jira off')`, {
    what: 'what to do said',
  });

  ctx.assert.ok((await cfg()).jira, 'nothing taken off yet');
  await jira('.sjmail', '');
  await until(async () => !(await cfg()).jira, { what: 'both empty: Jira off' });

  // ---- ⌥⌘O: the project named wears the crystal ball, and the key says where it goes ----
  await set('#quickSel', repo);
  await until(async () => (await cfg()).quick === repo, { what: '⌥⌘O saved' });
  await ctx.waitFor(`!!${cardOf(two.id)}?.querySelector('.repo svg')`, { what: 'the crystal ball on its card' });
  // …and the keys sheet's row for it says so (the settings' Keys pane did, until 2026-10-16)
  await ctx.cmd('Comma');

  await ctx.evaluate(
    `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelector('#keysheet').open`, { what: 'the keys sheet' });

  ctx.assert.equal(
    await ctx.evaluate(
      `(r => r.querySelector('span').firstChild.textContent)([...document.querySelectorAll('#ksbody .kr')].find(r => r.querySelector('kbd').textContent === '⌥⌘O'))`,
    ),
    `a new chat in ${repo}`,
  );

  await ctx.evaluate(`document.querySelector('#keysheet').close()`);
  await openSetup();

  // ---- a colour, and ⌥-click to take it off ----
  await set('.sadd', repo);

  await ctx.waitFor(`document.activeElement?.matches('#setup .srow.proj[data-name="${repo}"] .ssw input')`, {
    what: 'the new row, its colour with the keyboard',
  });

  await ctx.evaluate(`document.querySelector('#setup .srow.proj[data-name="${repo}"] .stile').click()`); // closed again

  // the square once (2026-10-16): its initials on it, the colour under it only once it is clicked
  const shown = sel =>
    `(e => !!e && e.getClientRects().length > 0)(document.querySelector('#setup .srow.proj[data-name="${repo}"] ${sel}'))`;

  out.square = await ctx.evaluate(
    `({ text: document.querySelector('#setup .srow.proj[data-name="${repo}"] .stile').textContent, colour: ${shown('.ssw')} })`,
  );

  ctx.assert.equal(out.square.colour, false, 'the square alone, closed');
  ctx.assert.match(out.square.text, /^[A-Z0-9]{1,4}$/, 'its initials on it');
  await ctx.evaluate(`document.querySelector('#setup .srow.proj[data-name="${repo}"] .stile').click()`);

  out.opened = await ctx.evaluate(
    `({ colour: ${shown('.ssw')}, keys: document.activeElement?.matches('.ssw input'), expanded: document.querySelector('#setup .srow.proj[data-name="${repo}"] .stile').getAttribute('aria-expanded') })`,
  );

  ctx.assert.deepEqual(
    out.opened,
    { colour: true, keys: true, expanded: 'true' },
    'a click opens its colour, with the keys',
  );

  await ctx.settle();
  await ctx.shot('square-open');
  await ctx.evaluate(`document.querySelector('#setup .srow.proj[data-name="${repo}"] .stile').click()`);
  ctx.assert.equal(await ctx.evaluate(shown('.ssw')), false, 'and closes it again');
  await set('.sadd', tmp);
  await set(`.srow.proj[data-name="${tmp}"] input[type=color]`, '#cc3366');
  await until(async () => (await cfg()).projects[tmp]?.color === '#cc3366', { what: 'the colour saved' });
  await ctx.waitFor(`${cardOf(plain.id)}.style.getPropertyValue('--repo') === '#cc3366'`, { what: 'the card in it' });
  await ctx.shot('popover-set');

  await ctx.evaluate(
    `document.querySelector('#setup .srow.proj[data-name="${tmp}"] .ssw').dispatchEvent(new MouseEvent('click', { altKey: true, bubbles: true, cancelable: true }))`,
  );

  await until(async () => !(await cfg()).projects[tmp], {
    what: 'the colour taken off — and the row with it, nothing left on it',
  });

  await ctx.waitFor(`${cardOf(plain.id)}.style.getPropertyValue('--repo') === ''`, {
    what: 'the card with no colour again',
  });

  // ---- this browser's: ⌥ in the terminal (the code's fold, always on, and the dates, day first, went on 2026-09-28) ----
  // (the days named since 2026-10-12: Yesterday, the weekday within the week, then DD-MM-YYYY; today none since 2026-10-14)
  out.days = await ctx.evaluate(`[...document.querySelectorAll('#slist .gsep.day b')].map(b => b.textContent)`);

  ctx.assert.ok(
    out.days.length &&
      out.days.every(day => day !== 'Today' && /^(Yesterday|[A-Z][a-z]+day|\d\d-\d\d-\d{4})$/.test(day)),
    `the day labels by name, else day first: ${out.days}`,
  );

  await ctx.evaluate(`document.querySelector('#optMeta').click()`);

  out.prefs = await ctx
    .peix('prefs()')
    .then(prefs => ({ foldCode: prefs.foldCode, foldBy: prefs.foldBy, optMeta: prefs.optMeta, dates: prefs.dates }));

  ctx.assert.deepEqual(out.prefs, { foldCode: undefined, foldBy: undefined, optMeta: false, dates: undefined });
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#foldCode')`), false, "no switch for the code's fold");
  return out;
}
