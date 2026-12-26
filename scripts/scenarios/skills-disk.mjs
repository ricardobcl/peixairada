// Skills against what is on disk (2026-12-26). What this checks: a skill's page and an agent's are read again as Skills
// opens, so a chat that rewrote the file meanwhile shows in its text, its header and its files.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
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
  makeFixture(claudeDir, [{ cwd: repo, title: 'Cut the release', prompt: 'cut it', reply: 'cut', at: new Date() }]);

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

  return { ok: true };
}
