// The skill editor (2026-12-12): a skill's SKILL.md edited in its page, with real keys — Edit, the text field over its
// coloured copy (a click on a letter of the copy puts the caret on that letter, past emoji, a tab and a word too long
// for its line), Tab, a list going on at ⏎, what Claude sees as you type, the header as a form writing its own lines,
// ⌘S; a chat's change on disk under an edit shown and chosen over, under none taken quietly; Write · Split · Preview;
// find and replace; an unsaved edit kept through a reload (its row's dot) and let go by Cancel; a script from the Files
// tab, read-only till Edit, its mode kept; Ask Claude about a selection (a chat with the passage); claude.ai's skill
// read-only; a blank skill of yours opened here, the caret on its description; esc back to reading. Stills to LOOK_OUT.
import { mkdirSync, readFileSync, realpathSync, statSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { skView: 'write', skForm: true } };

const OUT = process.env.LOOK_OUT || '';

const NOTES = [
  '---',
  'name: release-notes',
  'description: Draft the release notes from the commits since the last tag, then open a PR with them. Use when asked to cut or ship a release.',
  'allowed-tools: Bash(git *) Read',
  'argument-hint: "[version]"',
  '---',
  '',
  '# Cutting the notes',
  '',
  'The notes are for the people who use the storefront, not for the code.',
  '',
  '## 1. Gather',
  '',
  '```sh',
  'git describe --tags --abbrev=0',
  '```',
  '',
  '## 2. Draft, then ask',
  '',
  '- Write the new section of CHANGELOG.md, grouped: **Added**, **Fixed**',
  '- Stop: the person edits it before anything is pushed',
  '',
].join('\n');

export default async function (ctx) {
  const root = realpathSync(tmpDir('peix-sked-'));
  const repo = join(root, 'storefront');
  const claudeDir = ctx.fixture.dir;
  const notesDir = join(repo, '.claude', 'skills', 'release-notes');
  const notes = join(notesDir, 'SKILL.md');
  const script = join(notesDir, 'scripts', 'since-tag.sh');
  const synced = join(claudeDir, 'skills', 'synced', 'bucket-1', 'deep-research');

  mkdirSync(join(repo, '.git'), { recursive: true });
  mkdirSync(join(notesDir, 'scripts'), { recursive: true });
  writeFileSync(notes, NOTES);
  writeFileSync(script, 'git log "$(git describe --tags --abbrev=0)"..HEAD --oneline\n');
  chmodSync(script, 0o755);
  mkdirSync(synced, { recursive: true });
  writeFileSync(join(synced, 'SKILL.md'), '---\nname: deep-research\ndescription: Research a topic\n---\n\nDig.\n');
  makeFixture(claudeDir, [{ cwd: repo, title: 'Cut the release', prompt: 'cut it', reply: 'cut', at: new Date() }]);

  const run = js => ctx.evaluate(js);
  const press = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const area = `document.querySelector('#skpage .skedstack textarea')`;
  const value = () => run(`${area}.value`);

  const key = (keyName, code, vk, modifiers = 0, extra = {}) =>
    ctx
      .send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: keyName,
        code,
        windowsVirtualKeyCode: vk,
        modifiers,
        ...extra,
      })
      .then(() =>
        ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: vk, modifiers }),
      );

  const enter = () => key('Enter', 'Enter', 13, 0, { text: '\r' });
  const type = text => ctx.send('Input.insertText', { text });
  const save = () => key('s', 'KeyS', 83, 4);

  const click = async point => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 });
    }
  };

  const snap = async name => {
    if (!OUT) return;
    await ctx.settle();
    await ctx.sleep(200);
    const response = await ctx.send('Page.captureScreenshot', { format: 'png' });

    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `skill-edit-${name}.png`), Buffer.from(response.result.data, 'base64'));
  };

  const openSkill = async dir => {
    if (!(await run(`document.querySelector('#main').classList.contains('skills')`))) await ctx.key('KeyA');
    await ctx.waitFor(`document.querySelector('#sklist .skrow[data-id="${dir}"]')`, { what: `its row: ${dir}` });
    await press(`#sklist .skrow[data-id="${dir}"]`);
    await ctx.waitFor(`document.querySelector('#skpage .skpt h2')`, { what: 'its page' });
  };

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.waitFor(`window.peix.sessions().some(s => s.cwd === ${JSON.stringify(repo)})`, { what: 'the repo’s chat' });

  // ---- Edit: its SKILL.md's source in the page, the caret where the body starts ----
  await openSkill(notesDir);
  await ctx.waitFor(`document.querySelector('#skpage .skmd h1')`, { what: 'its SKILL.md, read' });
  await snap('read');
  await press('#skpage [data-act="edit"]');
  await ctx.waitFor(`${area} && document.activeElement === ${area}`, { what: 'the editor, with the keys' });

  ctx.assert.deepEqual(
    await run(
      `[document.querySelector('#skpage').classList.contains('edlay'), ${area}.readOnly, ${area}.selectionStart, document.querySelector('#skpage .skedstate').dataset.s]`,
    ),
    [true, false, NOTES.indexOf('# Cutting'), 'saved'],
    'the page laid out for it, writable, the caret on the body',
  );

  ctx.assert.equal(await value(), NOTES);

  ctx.assert.equal(
    await run(`document.querySelector('#skpage .skedstack pre').textContent`),
    `${NOTES} `,
    'the copy is the text (and the space that draws its last line)',
  );

  ctx.assert.ok(
    await run(
      `document.querySelectorAll('#skpage .skedstack pre .hljs-section, #skpage .skedstack pre .hljs-attr').length >= 4`,
    ),
    'coloured: headings and the header’s keys',
  );

  // ---- the layers in step: a click on a letter of the copy puts the caret on that letter ----
  await run(
    `(() => { const box = ${area}; box.focus(); box.setSelectionRange(box.value.length, box.value.length); })()`,
  );

  await type(
    '\nA long line 🐟🐟 with emoji, a\ttab, wide ＷＩＤＥ letters and supercalifragilisticexpialidocious-and-then-some-more-text-that-never-breaks-anywhere-at-all-really-not-even-once and then the last words.\n',
  );

  await ctx.settle();
  const typed = await value();

  const aimAt = word =>
    run(`(() => {
      const pre = document.querySelector('#skpage .skedstack pre');
      const at = ${JSON.stringify(typed)}.indexOf(${JSON.stringify(word)});
      const walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (seen + node.data.length > at) {
          const range = document.createRange();
          range.setStart(node, at - seen);
          range.setEnd(node, at - seen + 1);
          const rect = range.getClientRects()[0];
          return { at, x: Math.round(rect.left + rect.width * 0.3), y: Math.round(rect.top + rect.height / 2) };
        }
        seen += node.data.length;
      }
      return null;
    })()`);

  const landed = [];

  for (const word of ['with emoji', 'tab, wide', 'letters and', 'not-even-once', 'last words', 'Gather', 'Stop:']) {
    const aim = await aimAt(word);

    // its line to the middle of the box, then aimed at again where it now is
    await run(
      `(src => { const box = src.getBoundingClientRect(); src.scrollTop += ${aim.y} - (box.top + box.height / 2); })(document.querySelector('#skpage .skedsrc'))`,
    );

    const again = await aimAt(word);

    await click(again);
    landed.push([word, (await run(`${area}.selectionStart`)) - again.at]);
  }

  ctx.assert.deepEqual(
    landed,
    landed.map(([word]) => [word, 0]),
    `each click landed on its letter: ${JSON.stringify(landed)}`,
  );

  ctx.assert.deepEqual(
    await run(`[${area}.scrollTop, ${area}.scrollHeight <= ${area}.clientHeight + 1]`),
    [0, true],
    'the field never scrolls itself: the box round both does',
  );

  // back to the file as it was, for the steps on
  await run(`(() => { const box = ${area}; box.focus(); box.select(); })()`);
  await type(NOTES);
  ctx.assert.equal(await value(), NOTES);

  // ---- a list goes on at ⏎, an empty item ends it; Tab indents ----
  await run(
    `(() => { const box = ${area}; const at = box.value.indexOf('is pushed') + 9; box.focus(); box.setSelectionRange(at, at); })()`,
  );

  await enter();
  await type('Tag the release');
  await enter();
  await enter();
  await type('Done.');
  await key('Tab', 'Tab', 9);
  await type('x');

  ctx.assert.match(
    await value(),
    /- Stop: the person edits it before anything is pushed\n- Tag the release\nDone\. {2}x\n$/,
    'the list went on, then ended; Tab two spaces',
  );

  ctx.assert.equal(await run(`document.querySelector('#skpage .skedstate').dataset.s`), 'dirty');

  // ---- what Claude sees, as typed ----
  const sees = () =>
    run(
      `[document.querySelector('#skpage .skedsees .count').textContent, document.querySelector('#skpage .skedsees .line').textContent, [...document.querySelectorAll('#skpage .skedsees .checks li')].map(li => (li.className || 'ok') + ':' + li.textContent)]`,
    );

  const before = await sees();

  const words = /^description: (.*)$/m.exec(NOTES)[1];

  ctx.assert.equal(before[0], `${words.length} of 1,536 characters`);
  ctx.assert.match(before[1], /^- release-notes: Draft the release notes/);
  ctx.assert.ok(before[2].includes('ok:Named as its folder'), JSON.stringify(before[2]));

  // ---- the header as a form: each control writes its own lines ----
  await ctx.fill('#skpage .skedform [data-f="name"]', 'release-note');
  ctx.assert.match(await value(), /^---\nname: release-note\ndescription:/);
  ctx.assert.ok((await sees())[2].includes('warn:Named release-note in a folder called release-notes'));
  await ctx.fill('#skpage .skedform [data-f="name"]', 'release-notes');

  await ctx.fill(
    '#skpage .skedform [data-f="description"]',
    'Draft the release notes: the commits since the last tag. Use when asked to ship.',
  );

  ctx.assert.match(
    await value(),
    /\ndescription: "Draft the release notes: the commits since the last tag\. Use when asked to ship\."\n/,
    'a value YAML would misread, quoted',
  );

  await press('#skpage .skedform [data-f="auto"]');
  ctx.assert.match(await value(), /\ndisable-model-invocation: true\n---/);
  ctx.assert.match((await sees())[0], /not listed/);
  await press('#skpage .skedform [data-f="auto"]');
  ctx.assert.doesNotMatch(await value(), /disable-model-invocation/);
  await run(`(() => { const box = document.querySelector('#skpage [data-f="tool"]'); box.focus(); })()`);
  await type('Grep');
  await enter();

  ctx.assert.match(
    await value(),
    /\nallowed-tools: Bash\(git \*\), Read, Grep\n/,
    'a tool added to those a space stood between',
  );

  await press('#skpage .skchip[data-tool="Read"]');
  ctx.assert.match(await value(), /\nallowed-tools: Bash\(git \*\), Grep\n/, 'and one taken off');
  await snap('form');

  // ---- ⌘S: saved, and it stays ----
  await run(`${area}.focus()`);
  const mine = await value();

  await save();
  await ctx.waitFor(`document.querySelector('#skpage .skedstate').dataset.s === 'saved'`, { what: 'saved' });
  ctx.assert.equal(readFileSync(notes, 'utf8'), mine, 'on disk as typed');
  ctx.assert.equal(await run(`!!${area} && !${area}.readOnly`), true, '⌘S stays in the editor');

  // ---- a chat changes it under an edit: shown, and chosen over ----
  await run(
    `(() => { const box = ${area}; box.focus(); box.setSelectionRange(box.value.length, box.value.length); })()`,
  );

  await type('A line of mine.\n');
  const theirs = mine.replace('# Cutting the notes', '# Cutting the release notes');

  writeFileSync(notes, theirs);

  await ctx.waitFor(`document.querySelector('#skpage .skedstate').dataset.s === 'clash'`, {
    what: 'the change on disk, seen',
    timeout: 10_000,
  });

  ctx.assert.equal(await run(`document.querySelector('#skpage .skedclash').hidden`), false);
  ctx.assert.equal(await run(`document.querySelector('#skpage [data-ed="save"]').disabled`), true, 'Save waits');
  await save();
  ctx.assert.equal(readFileSync(notes, 'utf8'), theirs, '⌘S writes nothing over it');
  await press('#skpage [data-ed="diff"]');

  ctx.assert.match(
    await run(`document.querySelector('#skpage .skeddiff').textContent`),
    /− # Cutting the notes\n\+ # Cutting the release notes/,
  );

  await snap('clash');
  await press('#skpage [data-ed="mine"]');

  await ctx.waitFor(`document.querySelector('#skpage .skedstate').dataset.s === 'saved'`, {
    what: 'mine saved over it',
  });

  ctx.assert.equal(readFileSync(notes, 'utf8'), `${mine}A line of mine.\n`);

  // untouched: the editor takes the new text, and says so
  writeFileSync(notes, `${mine}A line of a chat’s.\n`);

  await ctx.waitFor(`${area}.value.endsWith('A line of a chat’s.\\n')`, {
    what: 'the new text taken',
    timeout: 10_000,
  });

  ctx.assert.match(await run(`document.querySelector('#skpage .skedflash').textContent`), /You hadn’t typed anything/);

  // ---- Write · Split · Preview ----
  await press('#skpage [data-view="split"]');

  await ctx.waitFor(`document.querySelector('#skpage .skedpv .skmd h1')?.textContent === 'Cutting the notes'`, {
    what: 'the preview',
  });

  ctx.assert.deepEqual(
    await run(
      `[getComputedStyle(document.querySelector('#skpage .skedsrc')).display, getComputedStyle(document.querySelector('#skpage .skedpv')).display]`,
    ),
    ['block', 'block'],
    'side by side',
  );

  await snap('split');
  await press('#skpage [data-view="write"]');

  // ---- find and replace ----
  await run(`${area}.focus()`);
  await key('f', 'KeyF', 70, 4);
  await ctx.waitFor(`document.activeElement?.matches('#skpage .skedq')`, { what: 'the find, with the keys' });
  await type('release');
  ctx.assert.match(await run(`document.querySelector('#skpage .skedn').textContent`), /^1 of \d+$/);
  const count = Number((await run(`document.querySelector('#skpage .skedn').textContent`)).split(' of ')[1]);

  await enter();
  ctx.assert.equal(await run(`document.querySelector('#skpage .skedn').textContent`), `2 of ${count}`);
  ctx.assert.equal(await run(`CSS.highlights.get('skmatch')?.size`), count, 'every match painted on the copy');
  await snap('find');
  await ctx.fill('#skpage .skedr', 'RELEASE');
  await press('#skpage [data-ed="repall"]');
  ctx.assert.equal((await value()).match(/RELEASE/g)?.length, count, 'all replaced');
  await key('z', 'KeyZ', 90, 4, { commands: ['undo'] });
  await run(`${area}.focus()`);
  await key('z', 'KeyZ', 90, 4, { commands: ['undo'] });
  ctx.assert.equal((await value()).match(/RELEASE/g), null, 'and one ⌘Z takes them all back');
  await press('#skpage [data-ed="findx"]');
  ctx.assert.equal(await run(`CSS.highlights.has('skmatch')`), false);

  // ---- an unsaved edit outlives a reload, its row's dot; Cancel lets it go ----
  await run(
    `(() => { const box = ${area}; const at = box.value.indexOf('# Cutting'); box.focus(); box.setSelectionRange(at, at); })()`,
  );

  await type('A draft line.\n\n');
  await ctx.sleep(400);
  await ctx.reload();
  await openSkill(notesDir);
  await ctx.waitFor(`${area}?.value.includes('A draft line.')`, { what: 'the draft back, in the editor' });

  ctx.assert.equal(
    await run(`!!document.querySelector('#sklist .skrow[data-id="${notesDir}"] .skdraft')`),
    true,
    'its row’s dot',
  );

  ctx.assert.match(
    await run(`document.querySelector('#skpage .skedflash').textContent`),
    /unsaved edit from .* is back/,
  );

  await press('#skpage [data-ed="cancel"]');
  ctx.assert.equal(await run(`document.querySelector('#skpage .skedconfirm').hidden`), false, 'asked first');
  await press('#skpage [data-ed="discard"]');

  await ctx.waitFor(`!document.querySelector('#skpage .sked') && document.querySelector('#skpage .skmd h1')`, {
    what: 'back to reading',
  });

  ctx.assert.equal(
    await run(`!!document.querySelector('#sklist .skrow[data-id="${notesDir}"] .skdraft')`),
    false,
    'the dot gone',
  );

  ctx.assert.doesNotMatch(readFileSync(notes, 'utf8'), /A draft line/);

  // ---- a script from the Files tab: read-only, Edit, ⌘S; its mode kept — SKILL.md's edit a draft meanwhile ----
  await press('#skpage [data-act="edit"]');
  await ctx.waitFor(`${area} && !${area}.readOnly`, { what: 'editing its SKILL.md' });

  await run(
    `(() => { const box = ${area}; box.focus(); box.setSelectionRange(box.value.length, box.value.length); })()`,
  );

  await type('An edit left open.\n');
  await press('#skpage .sktabs [data-tab="files"]');
  await press('#skpage .skfile[data-path="scripts/since-tag.sh"]');
  await ctx.waitFor(`${area}?.value.startsWith('git log')`, { what: 'the script, open' });

  ctx.assert.deepEqual(
    await run(
      `[${area}.readOnly, !!document.querySelector('#skpage .skedstack pre .hljs-built_in, #skpage .skedstack pre .hljs-string'), document.querySelector('#skpage .skedname').textContent]`,
    ),
    [true, true, 'scripts/since-tag.sh'],
    'read-only, coloured as bash: the script, not the SKILL.md left open',
  );

  ctx.assert.ok(
    await run(`!!document.querySelector('#sklist .skrow[data-id="${notesDir}"] .skdraft')`),
    'which is a draft',
  );

  await snap('file');

  await press('#skpage [data-ed="edit"]');

  await run(
    `(() => { const box = ${area}; box.focus(); box.setSelectionRange(box.value.length, box.value.length); })()`,
  );

  await type('echo done\n');
  await save();
  await ctx.waitFor(`document.querySelector('#skpage .skedstate').dataset.s === 'saved'`, { what: 'the script saved' });
  ctx.assert.match(readFileSync(script, 'utf8'), /echo done\n$/);
  ctx.assert.equal(statSync(script).mode & 0o777, 0o755, 'its mode kept');
  await press('#skpage [data-ed="back"]');

  await ctx.waitFor(`document.querySelector('#skpage .skfile') && !document.querySelector('#skpage .sked')`, {
    what: 'its files again',
  });

  await press('#skpage .sktabs [data-tab="md"]');

  await ctx.waitFor(`${area}?.value.endsWith('An edit left open.\\n') && !${area}.readOnly`, {
    what: 'SKILL.md’s edit back, as it was left',
  });

  await press('#skpage [data-ed="cancel"]');
  await press('#skpage [data-ed="discard"]');
  await ctx.waitFor(`!document.querySelector('#skpage .sked')`, { what: 'let go' });

  // ---- claude.ai's: read-only, said where Edit would be ----
  await openSkill(synced);
  await ctx.waitFor(`document.querySelector('#skpage .skro')`, { what: 'its read-only line' });

  ctx.assert.deepEqual(
    await run(
      `[!!document.querySelector('#skpage [data-act="edit"]'), document.querySelector('#skpage .skro')?.textContent]`,
    ),
    [
      false,
      'Read-only here: claude.ai’s sync rewrites it: change it on claude.ai. ··· copies it into a project, where it is yours to edit.',
    ],
  );

  await snap('synced');

  // ---- a blank skill of yours, opened here with the caret on its description ----
  await press('#skNew');
  await ctx.waitFor(`document.querySelector('#sknew[open]')`, { what: 'New skill' });
  await press('#sknew [data-mode="blank"]');
  await press('#sknew [data-where="yours"]');
  await ctx.fill('#sknewname', 'standup');
  await ctx.fill('#sknewdesc', 'Yesterday’s chats and today’s PRs in one paragraph.');
  await run(`document.querySelector('#sknew form').requestSubmit()`);
  const standup = join(claudeDir, 'skills', 'standup');

  await ctx.waitFor(`${area}?.value.includes('name: standup') && document.activeElement === ${area}`, {
    what: 'the new one in the editor',
  });

  const caret = await run(`[${area}.selectionStart, ${area}.value]`);

  ctx.assert.equal(
    caret[1].slice(0, caret[0]).split('\n').pop(),
    'description: "Yesterday’s chats and today’s PRs in one paragraph.',
    'the caret at its description’s end',
  );

  ctx.assert.ok(
    readFileSync(join(standup, 'SKILL.md'), 'utf8').startsWith('---\nname: standup\n'),
    'in ~/.claude/skills',
  );

  await type(' Use each morning.');
  await save();
  await ctx.waitFor(`document.querySelector('#skpage .skedstate').dataset.s === 'saved'`, { what: 'yours saved' });
  ctx.assert.match(readFileSync(join(standup, 'SKILL.md'), 'utf8'), /paragraph\. Use each morning\."/);

  // ---- esc: out of the text, then back to reading ----
  await key('Escape', 'Escape', 27);
  ctx.assert.notEqual(await run(`document.activeElement === ${area}`), true, 'esc leaves the text');
  await key('Escape', 'Escape', 27);

  await ctx.waitFor(
    `!document.querySelector('#skpage .sked') && document.querySelector('#main').classList.contains('skills')`,
    { what: 'reading, Skills still up' },
  );

  // ---- light, for the stills ----
  if (OUT) {
    await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await openSkill(notesDir);
    await press('#skpage [data-act="edit"]');
    await ctx.waitFor(`${area} && !${area}.readOnly`, { what: 'editing, light' });
    await press('#skpage [data-view="split"]');
    await ctx.waitFor(`document.querySelector('#skpage .skedpv .skmd h1')`, { what: 'the preview, light' });
    await snap('light');
    await press('#skpage [data-view="write"]');
    await key('Escape', 'Escape', 27);
    await key('Escape', 'Escape', 27);
    await ctx.waitFor(`!document.querySelector('#skpage .sked')`, { what: 'reading again' });
  }

  // ---- Ask Claude about a selection: a chat in the project, the passage in its words ----
  await openSkill(notesDir);
  await press('#skpage [data-act="edit"]');
  await ctx.waitFor(`${area} && !${area}.readOnly`, { what: 'editing again' });

  await run(`(() => {
    const send = window.fetch;

    window.__posted = [];
    window.fetch = (url, how) => {
      if (String(url).endsWith('/api/terminals') && how?.method === 'POST') window.__posted.push(how.body);
      return send(url, how);
    };
  })()`);

  await run(
    `(() => { const box = ${area}; const at = box.value.indexOf('- Stop:'); box.focus(); box.setSelectionRange(at, box.value.indexOf('\\n', at)); box.dispatchEvent(new Event('select')); })()`,
  );

  await press('#skpage [data-ed="ask"]');

  ctx.assert.match(
    await run(`document.querySelector('#skpage .skedask .skl').textContent`),
    /^Ask Claude about line \d+ of SKILL\.md/,
  );

  await type('Make it say who signs off');
  await snap('ask');
  await run(`document.querySelector('#skpage .skedask').requestSubmit()`);

  await ctx.waitFor(`!document.querySelector('#main').classList.contains('skills')`, {
    what: 'Skills gives the column to the chat',
  });

  await ctx.waitFor(`window.__posted.length`, { what: 'the chat asked for', timeout: 4000 });
  const asked = JSON.parse(await run(`window.__posted[0]`));

  ctx.assert.equal(asked.cwd, repo, 'in the project');

  ctx.assert.match(
    asked.prompt,
    /change .*release-notes\/SKILL\.md\. Line \d+ reads:\n\n```\n- Stop: the person edits it before anything is pushed\n```\n\nWhat I want: Make it say who signs off/,
  );

  return { landed, count };
}
