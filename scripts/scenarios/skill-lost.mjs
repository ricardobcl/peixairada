// An unsaved edit of a skill or an agent whose file goes from under it (a branch switched, a folder renamed). It stays
// on screen, says so and gives itself to copy, with nothing to save it to; the file back, it is saved as ever. Let go
// meanwhile, it is on the overview of its tab, there after a reload and gone from it with the file back: Copy, or
// Discard, which asks first. With another project in view it is not said to be gone. Stills to --shots.
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { skView: 'write', skForm: false } };

export default async function (ctx) {
  const out = {};
  const root = realpathSync(tmpDir('peix-sklost-'));
  const [repo, other] = ['storefront', 'billing'].map(name => join(root, name));
  const notes = join(repo, '.claude', 'skills', 'release-notes');
  const shipper = join(repo, '.claude', 'agents', 'shipper.md');

  for (const dir of [join(repo, '.git'), join(other, '.git'), join(notes, 'scripts'), join(shipper, '..')]) {
    mkdirSync(dir, { recursive: true });
  }

  writeFileSync(join(notes, 'SKILL.md'), '---\nname: release-notes\ndescription: Drafts the notes\n---\n\n# Notes\n');
  writeFileSync(join(notes, 'scripts', 'since.sh'), 'git log\n');
  writeFileSync(shipper, '---\nname: shipper\ndescription: Ships a release\n---\n\nShip it.\n');

  makeFixture(ctx.fixture.dir, [
    { cwd: repo, title: 'Cut the release', prompt: 'cut it', reply: 'cut', at: new Date() },
    { cwd: other, title: 'The bills', prompt: 'bill it', reply: 'billed', at: new Date() },
  ]);

  const run = js => ctx.evaluate(js);
  const press = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const area = `document.querySelector('#skpage .skedstack textarea')`;
  const drafts = () => run(`Object.keys(JSON.parse(localStorage.getItem('peixairada-skill-drafts') || '{}'))`);
  const away = path => renameSync(path, join(root, 'away'));
  const back = path => renameSync(join(root, 'away'), path);
  const state = said => `document.querySelector('#skpage .skedstate')?.dataset.s === '${said}'`;
  const lost = `document.querySelector('#main.skills #skpage .skline.lost')`;

  const row = async (id, there = true) => {
    const sel = `#sklist .skrow[data-id="${id}"]`;

    await ctx.waitFor(`${there ? '' : '!'}document.querySelector(${JSON.stringify(sel)})`, {
      what: `its row ${there ? 'there' : 'gone'}: ${id}`,
    });

    if (there) await press(sel);
  };

  const edit = async words => {
    await ctx.waitFor(`document.querySelector('#skpage :is([data-act="edit"], [data-aact="edit"])')`, { what: 'Edit' });
    await press('#skpage :is([data-act="edit"], [data-aact="edit"])');
    await ctx.waitFor(`${area} && document.activeElement === ${area}`, { what: 'the editor, with the keys' });
    await ctx.send('Input.insertText', { text: words });
    await ctx.waitFor(state('dirty'), { what: 'the edit, not saved' });
  };

  // the lists read again every second and a half, not every thirty
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `const every = window.setInterval; window.setInterval = (fn, ms, ...rest) => every(fn, ms === 30_000 ? 1_500 : ms, ...rest);
      window.__clip = []; navigator.clipboard.writeText = text => { window.__clip.push(text); return Promise.resolve(); };`,
  });

  await ctx.reload();
  await ctx.waitFor(`window.peix.sessions().some(s => s.cwd === ${JSON.stringify(repo)})`, { what: 'the chat' });
  await ctx.key('KeyA');

  // ---- a skill: gone under the edit, which stays, says so and is copied
  await row(notes);
  await edit('Twenty minutes of words. ');
  away(notes);
  await row(notes, false);
  await ctx.waitFor(state('gone'), { what: 'the edit said to have lost its file' });
  await ctx.sleep(2000); // and the lists read again since
  ctx.assert.ok(await run(`${area}?.value.includes('Twenty minutes of words.')`), 'the edit still there');
  ctx.assert.ok(await run(`document.querySelector('#skpage .skedgone').getClientRects().length`), 'said over it');

  ctx.assert.equal(
    await run(`document.querySelector('#skpage [data-ed="save"]').disabled`),
    true,
    'nothing to save to',
  );

  await press('#skpage [data-ed="copy"]');
  ctx.assert.match((await run(`window.__clip`))[0], /Twenty minutes of words\. /);
  await ctx.settle();
  await ctx.shot('gone');

  // the file back: saved as ever
  back(notes);
  await ctx.waitFor(state('dirty'), { what: 'the file back' });
  await press('#skpage [data-ed="save"]');
  await ctx.waitFor(`!${area}`, { what: 'saved, and reading again' });
  ctx.assert.match(readFileSync(join(notes, 'SKILL.md'), 'utf8'), /Twenty minutes of words\. /);

  // ---- let go with its file gone: on the overview, after a reload too, and with its file back a dot on its row
  await row(notes);
  await edit('More of them. ');
  away(notes);
  await ctx.waitFor(state('gone'), { what: 'gone again' });
  await press('#skBudget');
  await press('#skBudget');
  await ctx.waitFor(lost, { what: 'the edit on the overview' });
  await ctx.reload(); // Skills is back by itself
  await ctx.waitFor(lost, { what: 'and after a reload' });
  ctx.assert.match(await run(`${lost}.textContent`), /^release-notesstorefront · unsaved, its file gone/);

  ctx.assert.ok(
    await run(`(span => span.scrollWidth <= span.clientWidth)(${lost}.querySelector('span'))`),
    'said whole',
  );

  ctx.assert.equal(await run(`${lost}.closest('section').querySelector('h3 em').textContent`), '1');
  await press('#skpage [data-lose="copy"]');
  ctx.assert.match((await run(`window.__clip`))[0], /More of them\. /);
  await ctx.settle();
  await ctx.shot('overview');
  await run(`document.documentElement.dataset.theme = 'dark'`);
  await ctx.settle();
  await ctx.shot('overview-dark');
  back(notes);
  await ctx.waitFor(`!${lost} && document.querySelector('#sklist .skdraft')`, { what: 'its row’s dot, the file back' });
  away(notes);
  await ctx.waitFor(lost, { what: 'the edit there again' });
  await press('#skpage [data-lose="ask"]');
  ctx.assert.match(await run(`${lost}.textContent`), /It goes for good/);
  ctx.assert.equal((await drafts()).length, 1, 'asked first');
  await ctx.settle();
  await ctx.shot('asked');
  await press('#skpage [data-lose="keep"]');
  ctx.assert.ok(await run(`${lost}.querySelector('[data-lose="copy"]')`), 'kept');
  await press('#skpage [data-lose="ask"]');
  await press('#skpage [data-lose="drop"]');
  await ctx.waitFor(`!${lost}`, { what: 'the edit let go' });
  ctx.assert.deepEqual(await drafts(), []);
  back(notes);

  // ---- a file of its Files tab gone while the skill stays: said over the edit, and let go it goes back to the list
  await row(notes);
  await press('#skpage .sktabs [data-tab="files"]');
  await ctx.waitFor(`document.querySelector('#skpage .skfile[data-path="scripts/since.sh"]')`, { what: 'its files' });
  await press('#skpage .skfile[data-path="scripts/since.sh"]');
  await ctx.waitFor(`document.querySelector('#skpage [data-ed="edit"]')`, { what: 'the script' });
  await press('#skpage [data-ed="edit"]');
  await ctx.send('Input.insertText', { text: 'echo mine\n' });
  await ctx.waitFor(state('dirty'), { what: 'the script’s edit' });
  away(join(notes, 'scripts'));
  await ctx.waitFor(state('gone'), { what: 'the script gone' });
  await press('#skpage [data-ed="cancel"]');
  await press('#skpage [data-ed="discard"]');
  await ctx.waitFor(`document.querySelector('#skpage .skfiles') && !${area}`, { what: 'the files again' });
  ctx.assert.deepEqual(await drafts(), []);

  // ---- an agent the same, in the dark
  await press('#skhd [data-kind="agents"]');
  await row(shipper);
  await edit('Words for the agent. ');
  renameSync(shipper, `${shipper}.off`);
  await row(shipper, false);
  await ctx.waitFor(state('gone'), { what: 'the agent’s edit said to have lost its file' });
  await ctx.sleep(2000);
  ctx.assert.ok(await run(`${area}?.value.includes('Words for the agent.')`), 'the agent’s edit still there');
  await ctx.settle();
  await ctx.shot('agent-dark');
  await press('#skBudget');
  await press('#skBudget');
  await ctx.waitFor(lost, { what: 'the agent’s edit on its overview' });
  ctx.assert.match(await run(`${lost}.textContent`), /^shipperstorefront/);

  // the skills' tab has none of it, nor has another project's view
  await press('#skhd [data-kind="skills"]');
  await press('#skBudget');
  await press('#skBudget');
  await ctx.waitFor(`document.querySelector('#skpage .skover') && !${lost}`, { what: 'the skills’ overview' });
  await press('#skhd [data-kind="agents"]');
  await ctx.waitFor(lost, { what: 'the agents’ again' });

  await run(
    `(() => { const key = 'peixairada-prefs', prefs = JSON.parse(localStorage.getItem(key)); prefs.project = ${JSON.stringify(other)}; localStorage.setItem(key, JSON.stringify(prefs)); })()`,
  );

  await ctx.reload(); // Skills is back by itself

  await ctx.waitFor(`/agents reach billing/.test(document.querySelector('#skpage .skover h2')?.textContent)`, {
    what: 'the other project’s agents',
  });

  ctx.assert.equal(await run(`!!${lost}`), false, 'not said to be gone: its folder was not asked for');
  out.drafts = (await drafts()).length;
  ctx.assert.equal(out.drafts, 1, 'and kept');
  return out;
}
