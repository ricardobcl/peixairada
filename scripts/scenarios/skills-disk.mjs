// Skills against what is on disk, and its box (2026-12-26). What this checks: a skill's page and an agent's are read
// again as Skills opens, so a chat that rewrote the file meanwhile shows in its text, its header and its files; the
// box's best match leads, its group too, and ⏎ opens it; accents don't count, there or in the chat picker; what is typed
// while a save is on its way is still to save; the New skill box names the project it writes in, one taken off the list
// too, and keeps the name typed as you choose where.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { skView: 'write', skForm: false } };

export default async function (ctx) {
  const root = realpathSync(tmpDir('peix-skdisk-'));
  const repo = join(root, 'storefront');
  const claudeDir = ctx.fixture.dir;

  const write = (path, front, body) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, `---\n${front}\n---\n\n${body}\n`);
  };

  const skill = name => join(repo, '.claude', 'skills', name);
  const agent = join(repo, '.claude', 'agents', 'shipper.md');

  mkdirSync(join(repo, '.git'), { recursive: true });
  write(join(skill('notes'), 'SKILL.md'), 'name: notes\ndescription: Draft the release notes', '# Old steps');
  write(agent, 'name: shipper\ndescription: Ships a release', 'Old prompt.');

  // one whose words only happen to hold the letters of "release" in order, one of yours that is about it
  write(join(skill('lint'), 'SKILL.md'), 'name: lint\ndescription: Run every lint, even as some errors stay', '# Lint');

  write(
    join(claudeDir, 'skills', 'train', 'SKILL.md'),
    'name: train\ndescription: O calendário do release',
    '# The train',
  );

  makeFixture(claudeDir, [
    { cwd: repo, title: 'Migração dos cartões', prompt: 'cut it', reply: 'cut', at: new Date() },
  ]);

  const run = js => ctx.evaluate(js);
  const press = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const open = `document.querySelector('#main').classList.contains('skills')`;

  const toggle = async on => {
    await ctx.key('KeyA');
    await ctx.waitFor(on ? open : `!${open}`, { what: on ? 'Skills' : 'the chat back' });
  };

  const row = async id => {
    const sel = `#sklist .skrow[data-id="${id}"]`;

    await ctx.waitFor(`document.querySelector(${JSON.stringify(sel)})`, { what: `its row: ${id}` });
    await press(sel);
  };

  const says = (words, what) =>
    ctx.waitFor(`document.querySelector('#skpage').textContent.includes(${JSON.stringify(words)})`, { what });

  await ctx.waitFor(`window.peix.sessions().length >= 1`, { what: 'the chat' });

  // ---- rewritten on disk while Skills is away ----
  await toggle(true);
  await row(skill('notes'));
  await says('Old steps', 'its SKILL.md');
  await toggle(false);
  write(join(skill('notes'), 'SKILL.md'), 'name: notes\ndescription: Rewritten\nmodel: opus', '# New steps');
  writeFileSync(join(skill('notes'), 'extra.md'), 'a new file\n');
  await toggle(true);
  await says('New steps', 'the text as rewritten');

  ctx.assert.deepEqual(
    await run(
      `[document.querySelector('#skpage .skfm').textContent.includes('Rewritten'), document.querySelector('#skpage .sktabs [data-tab="files"] em').textContent]`,
    ),
    [true, '2'],
    'its header and its files too',
  );

  await press('#skhd [data-kind="agents"]');
  await row(agent);
  await says('Old prompt.', 'its prompt');
  await toggle(false);
  write(agent, 'name: shipper\ndescription: Ships a release', 'New prompt.');
  await toggle(true);
  await says('New prompt.', 'the prompt as rewritten');
  await press('#skhd [data-kind="skills"]');

  // ---- typed while a save is on its way ----
  const notes = join(skill('notes'), 'SKILL.md');
  const onDisk = () => readFileSync(notes, 'utf8');
  const field = `document.querySelector('#skpage .skedstack textarea')`;
  const saved = () => run(`document.querySelector('#skpage [data-ed="save"]').disabled`);

  const writeOn = words =>
    run(
      `(area => { area.focus(); area.setSelectionRange(area.value.length, area.value.length); document.execCommand('insertText', false, ${JSON.stringify(words)}); })(${field})`,
    );

  await row(skill('notes'));
  await press('#skpage [data-act="edit"]');
  await ctx.waitFor(`${field}?.value.includes('New steps')`, { what: 'the editor' });

  await run(
    `(real => { window.fetch = async (url, options) => { const answer = await real(url, options); if (options?.method === 'PUT') await new Promise(done => setTimeout(done, 600)); return answer; }; })(window.fetch)`,
  );

  for (const { button, first, then } of [
    { button: false, first: 'one', then: 'two' },
    { button: true, first: 'three', then: 'four' },
  ]) {
    await writeOn(` ${first}`);

    if (button) await press('#skpage [data-ed="save"]');
    else {
      await run(
        `${field}.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', metaKey: true, bubbles: true, cancelable: true }))`,
      );
    }

    await waitFor(() => onDisk().includes(first), { what: `“${first}”, saved` });
    await writeOn(` ${then}`);
    await ctx.sleep(900);
    ctx.assert.equal(await run(`${field}?.value.trimEnd().endsWith(' ${then}')`), true, 'still in the editor');
    ctx.assert.equal(await saved(), false, 'and still to save');
    ctx.assert.ok(!onDisk().includes(then));
  }

  await press('#skpage [data-ed="save"]');
  await waitFor(() => onDisk().includes(' four'), { what: 'the last words, saved' });
  await ctx.waitFor(`!${field}`, { what: 'the page again' });

  // ---- the box ----
  const rows = () => run(`[...document.querySelectorAll('#sklist .skrow .skn')].map(name => name.textContent)`);

  const heads = () =>
    run(`[...document.querySelectorAll('#sklist .skgt')].map(head => head.childNodes[1].textContent)`);

  await ctx.fill('#skq', 'Release');

  await ctx.waitFor(`document.querySelector('#sklist .skrow .skn')?.textContent === 'train'`, {
    what: 'the best first',
  });

  ctx.assert.deepEqual(await heads(), ['Yours', 'storefront'], 'its group too');
  ctx.assert.ok((await rows()).includes('lint'), 'the rest still there, below');

  await run(
    `document.querySelector('#skq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await says('The train', '⏎ opens it');
  await ctx.settle();
  await ctx.shot('box');
  await ctx.fill('#skq', 'calendario');
  await ctx.waitFor(`document.querySelectorAll('#sklist .skrow').length === 1`, { what: 'found without its accent' });
  await ctx.fill('#skq', '');
  ctx.assert.deepEqual((await heads()).slice(0, 2), ['storefront', 'Yours'], 'the box empty, the groups as ever');
  await toggle(false);

  await ctx.key('KeyK');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'Find' });
  await ctx.fill('#pickq', 'migracao');
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.chat .n b')`, { what: 'the chat by its title' });

  ctx.assert.equal(
    await run(`document.querySelector('#picklist .pkrow.chat .n b').textContent`),
    'Migração',
    'the letters as written, marked',
  );

  await run(`document.querySelector('#pick').close()`);

  // ---- a new one, from a chat whose project was taken off the list ----
  const chat = await run(
    `window.peix.sessions().find(session => session.cwd === ${JSON.stringify(repo)} && /cart/.test(session.title || '')).id`,
  );

  await ctx.openChat(chat);
  await ctx.key('KeyN');
  await ctx.waitFor(`!!document.querySelector('#picklist .pkx[data-key="${repo}"]')`, { what: 'its project’s ×' });
  await press(`#picklist .pkx[data-key="${repo}"]`);
  await ctx.waitFor(`!document.querySelector('#picklist .pkx[data-key="${repo}"]')`, { what: 'it, off the list' });
  await run(`document.querySelector('#pick').close()`);
  await toggle(true);
  await press('#skNew');
  await press('#sknew [data-mode="blank"]');
  ctx.assert.equal(await run(`document.querySelector('#sknewdir').value`), repo, 'where it goes');
  await ctx.fill('#sknewname', 'where-am-i');
  await ctx.fill('#sknewdesc', 'Says where it is');
  await press('#sknew [data-where="yours"]');
  await press('#sknew [data-mode="describe"]');
  await press('#sknew [data-mode="blank"]');
  await press('#sknew [data-where="project"]');

  ctx.assert.deepEqual(
    await run(`['#sknewname', '#sknewdesc', '#sknewdir'].map(sel => document.querySelector(sel).value)`),
    ['where-am-i', 'Says where it is', repo],
    'what was typed, kept',
  );

  await ctx.settle();
  await ctx.shot('new');
  await press('#sknewgo');
  await waitFor(() => existsSync(join(skill('where-am-i'), 'SKILL.md')), { what: 'it, where the box said' });
  await ctx.waitFor(`!document.querySelector('#sknew').open`, { what: 'the box gone' });
  await press('#skNew');
  await press('#sknew [data-mode="blank"]');
  ctx.assert.equal(await run(`document.querySelector('#sknewname').value`), '', 'the next one has no name yet');
  await run(`document.querySelector('#sknew').close()`);

  return { ok: true };
}
