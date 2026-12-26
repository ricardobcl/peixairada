// Skills (⌥⌘A, the rail's book — 2026-12-12, night, later still) on the made-up board, under Graphite: the library in
// the list's place, grouped by where each skill lives — the project's, yours, claude.ai's, Claude Code's own, folded —,
// the chat and its properties stepping aside; a skill's page — its words, whether Claude picks it, its SKILL.md, its
// files (a script said so), the chats that used it, the agent that preloads it —; its state set in the project's
// settings.local.json and back; what the listing costs; the gallery, narrowed by a word; a skill begun blank, in the editor; the
// transcript's line for a use opening its page, and the chat's properties naming it; esc and the key back to the chat;
// "make a skill from it" on a card's menu; Find (⌥⌘K, after a /) and the launcher finding one. Stills of each to LOOK_OUT when it
// is set.
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chat, chats, endBoard, kit, PAGE, SF } from '../readme/board.mjs';
import { skillLines, skillListingLine } from '../fixture.mjs';

export { meta } from '../readme/board.mjs';

const claudeDir = dirname(dirname(dirname(chats[0].file)));
const market = join(dirname(claudeDir), 'market');

const skill = (dir, front, body = '# It\n\nDo it.\n') => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), `---\n${front}\n---\n\n${body}`);
};

// the project's, one with a script, one nobody uses; an agent that preloads one; yours, claude.ai's; a marketplace
const notesDir = join(SF, '.claude', 'skills', 'release-notes');

skill(
  notesDir,
  'name: release-notes\ndescription: Draft the release notes from the commits since the last tag, then open a PR with them. Use when asked to cut or ship a release.\nallowed-tools: Bash(git *), Bash(gh pr create *), Read\nargument-hint: "[version]"',
  "# Cutting the notes\n\nThe notes are for the people who use the storefront, not for the code.\n\n## 1. Gather\n\n```sh\ngit describe --tags --abbrev=0\ngit log v1.8.0..HEAD --no-merges --format='%h %s'\n```\n\n## 2. Draft, then ask\n\nWrite `CHANGELOG.md`’s new section and stop: the person edits it before anything is pushed.\n",
);

mkdirSync(join(notesDir, 'scripts'), { recursive: true });

writeFileSync(
  join(notesDir, 'scripts', 'since-tag.sh'),
  'git log "$(git describe --tags --abbrev=0)"..HEAD --oneline\n',
);

chmodSync(join(notesDir, 'scripts', 'since-tag.sh'), 0o755);

skill(
  join(SF, '.claude', 'skills', 'visual-snapshots'),
  'name: visual-snapshots\ndescription: Update the grid’s visual snapshots when a component’s look changes',
);

skill(
  join(SF, '.claude', 'skills', 'db-migrate'),
  'name: db-migrate\ndescription: Write a Postgres migration and check it against a copy',
);

mkdirSync(join(SF, '.claude', 'agents'), { recursive: true });

writeFileSync(
  join(SF, '.claude', 'agents', 'shipper.md'),
  '---\nname: shipper\ndescription: Ships a release\nskills:\n  - release-notes\n---\nShip it.\n',
);

skill(
  join(claudeDir, 'skills', 'pr-review'),
  'name: pr-review\ndescription: Review a PR the way the team does — risks first, nits last',
);

skill(
  join(claudeDir, 'skills', 'standup'),
  'name: standup\ndescription: Yesterday’s chats and today’s PRs, one paragraph\ndisable-model-invocation: true',
);

skill(
  join(claudeDir, 'skills', 'synced', 'bucket-1', 'deep-research'),
  'name: deep-research\ndescription: Research a topic across many sources into a report',
);

writeFileSync(
  join(claudeDir, 'skills', 'synced', 'bucket-1', 'manifest.json'),
  JSON.stringify({ skills: [{ name: 'deep-research', source: 'anthropic' }] }),
);

skill(join(market, 'plugins', 'explainer', 'skills', 'explain'), 'name: explain\ndescription: Explain a piece of code');
mkdirSync(join(market, '.claude-plugin'), { recursive: true });

writeFileSync(
  join(market, '.claude-plugin', 'marketplace.json'),
  JSON.stringify({
    name: 'acme-market',
    plugins: [
      {
        name: 'explainer',
        description: 'Explains code in plain words',
        category: 'learning',
        source: './plugins/explainer',
      },
      {
        name: 'deploy-check',
        description: 'Checks a deploy’s health before you merge',
        category: 'deployment',
        source: { source: 'github', repo: 'acme/deploy-check' },
      },
    ],
  }),
);

mkdirSync(join(claudeDir, 'plugins'), { recursive: true });

writeFileSync(
  join(claudeDir, 'plugins', 'known_marketplaces.json'),
  JSON.stringify({ 'acme-market': { installLocation: market } }),
);

// the grid's chat used it: its listing, Claude's pick of release-notes, your /pr-review
const grid = chat('Dark mode for the product grid');
const at = new Date(Date.now() - 20 * 60_000);

appendFileSync(
  grid.file,
  `${[
    skillListingLine({
      id: grid.id,
      cwd: SF,
      at,
      skills: [
        ['release-notes', 'Draft the release notes from the commits since the last tag'],
        ['visual-snapshots', 'Update the grid’s visual snapshots'],
        ['pr-review', 'Review a PR the way the team does'],
        ['anthropic-skills:deep-research', 'Research a topic'],
        ['code-review', 'Review the code for bugs'],
        ['simplify', 'Simplify the changed code'],
      ],
    }),
    ...skillLines({ id: grid.id, cwd: SF, skill: 'release-notes', dir: notesDir, at: new Date(at.getTime() + 60_000) }),
    ...skillLines({
      id: grid.id,
      cwd: SF,
      skill: 'pr-review',
      dir: join(claudeDir, 'skills', 'pr-review'),
      typed: true,
      args: 'only the draft one,\nnot the rest',
      at: new Date(at.getTime() + 120_000),
    }),
  ]
    .map(line => JSON.stringify(line))
    .join('\n')}\n`,
);

const OUT = process.env.LOOK_OUT || '';

export default async function (ctx) {
  const { theme, scale, board } = kit(ctx);
  const run = js => ctx.evaluate(js);
  const press = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);

  const shown = sel =>
    run(`(el => !!el && getComputedStyle(el).display !== 'none')(document.querySelector(${JSON.stringify(sel)}))`);

  const count = sel => run(`document.querySelectorAll(${JSON.stringify(sel)}).length`);

  const snap = async name => {
    if (!OUT) return;
    await ctx.settle();
    await ctx.sleep(300);
    const response = await ctx.send('Page.captureScreenshot', { format: 'png' });

    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `skills-${name}.png`), Buffer.from(response.result.data, 'base64'));
  };

  try {
    await scale(1);
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });
    await theme(false);
    await board({ cards: 'compact', cardsEven: true });
    await press('#shead h2 .repo'); // the list narrowed to storefront: the library follows the project in view
    await ctx.waitFor(`window.peix.prefs().project === ${JSON.stringify(SF)}`, { what: 'storefront in view' });

    // ---- the rail's book: the library in the list's place, the chat and its properties aside ----
    await press('#rail [data-place="skills"]');

    await ctx.waitFor(
      `document.querySelector('#main').classList.contains('skills') && document.querySelector('#sklist .skrow')`,
      { what: 'Skills open' },
    );

    ctx.assert.deepEqual(
      await run(
        `[${['#skills', '#skpage', '#chat', '#sessions', '#props'].map(sel => `getComputedStyle(document.querySelector('${sel}')).display !== 'none'`).join(', ')}]`,
      ),
      [true, true, false, false, false],
      'the library and the page; the chat, the list and the properties aside',
    );

    ctx.assert.equal(
      await run(`document.querySelector('#rail [data-place="skills"]').classList.contains('on')`),
      true,
      'the book lit',
    );

    await ctx.waitFor(
      `document.querySelectorAll('#sklist .skg').length >= 4 && !document.querySelector('#skpage .skover .skmute')?.textContent.includes('Reading')`,
      { what: 'the groups, the uses read' },
    );

    const groups = await run(
      `[...document.querySelectorAll('#sklist .skg .skgt')].map(button => [button.firstChild.nextSibling.textContent.trim(), button.getAttribute('aria-expanded')])`,
    );

    ctx.assert.deepEqual(
      groups.map(([label]) => label),
      ['This project', 'Yours', 'From claude.ai', 'Built into Claude Code'],
      `grouped by where each lives: ${JSON.stringify(groups)}`,
    );

    ctx.assert.equal(groups.at(-1)[1], 'false', 'Claude Code’s own folded at first');

    ctx.assert.deepEqual(
      await run(
        `[...document.querySelectorAll('#sklist .skg[data-g^="project"] ~ .skrow')].slice(0, 3).map(row => row.querySelector('.skn').textContent)`,
      ),
      ['db-migrate', 'release-notes', 'visual-snapshots'],
    );

    await snap('overview');

    // ---- a page ----
    await press(`#sklist .skrow[data-id="${notesDir}"]`);

    await ctx.waitFor(
      `document.querySelector('#skpage .skpt h2')?.textContent === 'release-notes' && document.querySelector('#skpage .skmd h1, #skpage .skmd h2')`,
      { what: 'its page and its SKILL.md' },
    );

    const page = await run(`(p => ({
      trig: p.querySelector('.sktrig').textContent,
      preloaded: [...p.querySelectorAll('.skfacts div')].find(div => div.querySelector('dt').textContent === 'Preloaded by')?.querySelector('dd').textContent,
      runs: [...p.querySelectorAll('.skfacts div')].find(div => div.querySelector('dt').textContent === 'Runs code')?.querySelector('dd').textContent,
      tabs: [...p.querySelectorAll('.sktabs button')].map(tab => tab.textContent),
      state: p.querySelector('.skstate [aria-checked="true"]')?.textContent,
    }))(document.querySelector('#skpage'))`);

    ctx.assert.match(page.trig, /Claude picked it 1 time/, `whether Claude picks it: ${page.trig}`);
    ctx.assert.equal(page.preloaded, 'shipper', 'the agent that preloads it');
    ctx.assert.match(page.runs, /scripts/, 'it runs a script, said so');
    ctx.assert.deepEqual(page.tabs, ['SKILL.md', 'Files2', 'Used in1']);
    ctx.assert.equal(page.state, 'On');
    await snap('page');

    await press('#skpage .sktabs [data-tab="files"]');
    await ctx.waitFor(`document.querySelectorAll('#skpage .skfile').length === 2`, { what: 'its files' });

    ctx.assert.match(
      await run(`document.querySelector('#skpage .skfile:nth-child(2)').textContent`),
      /scripts\/since-tag\.sh.*runs/,
    );

    await press('#skpage .sktabs [data-tab="uses"]');

    ctx.assert.match(
      await run(`document.querySelector('#skpage .skuse').textContent`),
      /Product grid follows the dark theme.*Claude picked it/,
    );

    // ---- its state, in the project's settings.local.json ----
    const settings = join(SF, '.claude', 'settings.local.json');

    await press('#skpage .skstate [data-state="off"]');

    await ctx.waitFor(`document.querySelector('#skpage .skstate [aria-checked="true"]')?.dataset.state === 'off'`, {
      what: 'off',
    });

    ctx.assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')), { skillOverrides: { 'release-notes': 'off' } });

    ctx.assert.equal(
      await run(`document.querySelector('#sklist .skrow.sel .skst').dataset.st`),
      'off',
      'its row says so',
    );

    await press('#skpage .skstate [data-state="on"]');

    await ctx.waitFor(`document.querySelector('#skpage .skstate [aria-checked="true"]')?.dataset.state === 'on'`, {
      what: 'on again',
    });

    ctx.assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')), {}, 'on is no entry');

    // ---- what the listing costs; the gallery ----
    await press('#skBudget');
    await ctx.waitFor(`document.querySelector('#skpage .skbud h3')`, { what: 'the cost' });

    ctx.assert.match(
      await run(`document.querySelector('#skpage .skbud h3').textContent`),
      /storefront.*characters.*6 skills/,
    );

    await snap('cost');

    await press('#skGallery');
    await ctx.waitFor(`document.querySelectorAll('#skpage .skplug').length === 2`, { what: 'the gallery' });
    await ctx.fill('#skgq', 'explain');
    await ctx.waitFor(`document.querySelectorAll('#skpage .skplug').length === 1`, { what: 'narrowed by a word' });
    ctx.assert.match(await run(`document.querySelector('#skpage .skplug').textContent`), /explainer.*brings 1 skill/);
    await snap('gallery');

    // ---- a skill begun blank ----
    await press('#skNew');
    await ctx.waitFor(`document.querySelector('#sknew[open]')`, { what: 'New skill' });
    await snap('new');
    await press('#sknew [data-mode="blank"]');
    await ctx.fill('#sknewname', 'changelog-check');
    await ctx.fill('#sknewdesc', 'Check the changelog has a line for every user-facing change. Use before a release.');
    await run(`document.querySelector('#sknew form').requestSubmit()`);

    await ctx.waitFor(
      `!document.querySelector('#sknew').open && document.querySelector('#skpage .skpt h2')?.textContent === 'changelog-check'`,
      { what: 'begun, and its page' },
    );

    ctx.assert.ok(
      existsSync(join(SF, '.claude', 'skills', 'changelog-check', 'SKILL.md')),
      'its SKILL.md in the project',
    );

    // opened here to write, not in an editor app (2026-12-12; skill-edit.mjs drives the editor)
    await ctx.waitFor(`document.activeElement === document.querySelector('#skpage .skedstack textarea')`, {
      what: 'the new skill in the editor, with the keys',
    });

    // ---- esc: the box's words first, then Skills, the chat where it was ----
    const esc = () =>
      ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });

    await run(`document.querySelector('#skq').focus()`);
    await ctx.fill('#skq', 'zzz');
    await ctx.waitFor(`document.querySelector('#sklist .skempty, #sklist .sknone')`, { what: 'nothing matches' });
    await esc();

    await ctx.waitFor(`document.querySelector('#skq').value === '' && document.querySelector('#sklist .skrow')`, {
      what: 'the box emptied, Skills still up',
    });

    ctx.assert.equal(await run(`document.querySelector('#main').classList.contains('skills')`), true);
    await run(`document.activeElement.blur()`); // the keys on the board, not in the box: esc is the capture handler's
    await esc(); // the editor's first: the new skill's page, read

    await ctx.waitFor(`!document.querySelector('#skpage .sked') && document.querySelector('#skpage .skpt h2')`, {
      what: 'the editor shut, its page read',
    });

    await esc();

    await ctx.waitFor(
      `!document.querySelector('#main').classList.contains('skills') && getComputedStyle(document.querySelector('#chat')).display !== 'none'`,
      { what: 'the chat back' },
    );

    ctx.assert.equal(await run(`window.peix.state().current`), grid.id, 'the one open before');

    // ---- the transcript's lines, and the properties ----
    await ctx.waitFor(`document.querySelectorAll('#log .skcall').length === 2`, { what: 'a line for each use' });

    ctx.assert.deepEqual(
      await run(
        `[...document.querySelectorAll('#log .skcall')].map(line => [line.querySelector('b').textContent, line.querySelector('span').textContent])`,
      ),
      [
        ['release-notes', 'Claude used it'],
        ['pr-review', 'you used it · only the draft one,\nnot the rest'],
      ],
    );

    await ctx.waitFor(`document.querySelector('#props [data-skill="release-notes"]')`, {
      what: 'the properties name it',
    });

    ctx.assert.match(await run(`document.querySelector('#props .gpmore[data-act="skills"]').textContent`), /6 listed/);

    await press('#log .skcall');

    await ctx.waitFor(
      `document.querySelector('#main').classList.contains('skills') && document.querySelector('#skpage .skpt h2')?.textContent === 'release-notes'`,
      { what: 'its page from the line' },
    );

    // ⌥⌘A again: back
    await ctx.key('KeyA');

    await ctx.waitFor(`!document.querySelector('#main').classList.contains('skills')`, {
      what: '⌥⌘A back to the chat',
    });

    // ---- Find (⌥⌘K): the chats alone, even typed; / the skills instead, typed by the box's switch or ⇥ too; the
    // launcher's / as well ----
    const found = () =>
      run(
        `[...document.querySelectorAll('#picklist .pkhd, #picklist .pkrow')].map(el => el.classList.contains('pkhd') ? '# ' + el.textContent : (el.classList.contains('skill') ? 'skill ' : 'chat ') + [...el.querySelector('.n').childNodes].filter(node => !node.classList?.contains('cur')).map(node => node.textContent).join(''))`,
      );

    await ctx.key('KeyK');
    await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'Find' });

    ctx.assert.match(await run(`document.querySelector('#pickq').placeholder`), /^Find — a chat in any project ·/);
    ctx.assert.equal(await count('#picklist .pkrow.skill'), 0, 'the box empty, the chats alone');
    await ctx.settle();

    const scope = () =>
      run(
        `[document.querySelector('#pickq').value, document.querySelector('#pickscope [aria-checked="true"]')?.textContent, document.activeElement?.id]`,
      );

    ctx.assert.deepEqual(await scope(), ['', 'Chats', 'pickq'], 'the switch says Chats');

    // over the box's end, centred on it, and the words stop before it
    const fit = await run(`(() => {
      const box = document.querySelector('#pickq').getBoundingClientRect();
      const sw = document.querySelector('#pickscope .pkmode').getBoundingClientRect();
      const words = box.right - parseFloat(getComputedStyle(document.querySelector('#pickq')).paddingRight);
      return { off: Math.abs((sw.top + sw.bottom) / 2 - (box.top + box.bottom) / 2), inside: sw.right < box.right && sw.top > box.top && sw.bottom < box.bottom, clear: sw.left - words };
    })()`);

    ctx.assert.ok(fit.off <= 1 && fit.inside && fit.clear >= 4, `the switch sits in the box: ${JSON.stringify(fit)}`);

    const clickOn = async sel => {
      const [left, top] = await run(
        `(r => [r.left + r.width / 2, r.top + r.height / 2])(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`,
      );

      for (const type of ['mousePressed', 'mouseReleased']) {
        await ctx.send('Input.dispatchMouseEvent', { type, x: left, y: top, button: 'left', clickCount: 1 });
      }
    };

    const tab = async () => {
      for (const type of ['keyDown', 'keyUp']) {
        await ctx.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      }
    };

    await ctx.fill('#pickq', 'release');
    await clickOn('#pickscope [data-sk="1"]');
    await ctx.waitFor(`document.querySelector('#picklist .pkrow.skill')`, { what: 'Skills, clicked' });
    ctx.assert.deepEqual(await scope(), ['/release', 'Skills', 'pickq'], 'a click types the /, the box keeps the keys');
    ctx.assert.equal(await count('#picklist .pkrow.chat'), 0, 'and the chats go');
    await snap('find-switch');
    await tab();
    await ctx.waitFor(`!document.querySelector('#pickq').value.startsWith('/')`, { what: '⇥ back to the chats' });
    ctx.assert.deepEqual(await scope(), ['release', 'Chats', 'pickq'], '⇥ takes the / off');
    await tab();
    await ctx.waitFor(`document.querySelector('#pickq').value === '/release'`, { what: '⇥ to the skills again' });
    await clickOn('#pickscope [data-sk="0"]');
    await ctx.waitFor(`document.querySelector('#pickq').value === 'release'`, { what: 'Chats, clicked' });
    await ctx.fill('#pickq', '/rel');

    await ctx.waitFor(`document.querySelector('#pickscope [data-sk="1"]').getAttribute('aria-checked') === 'true'`, {
      what: 'a typed / sets the switch',
    });

    await ctx.fill('#pickq', 'review');
    await ctx.waitFor(`document.querySelector('#picklist .pkrow.chat')`, { what: 'the chats, typed' });
    ctx.assert.equal(await count('#picklist .pkrow.skill'), 0, 'typed, still no skill');
    await ctx.fill('#pickq', 'release-notes');
    await ctx.waitFor(`document.querySelector('#picklist .none')`, { what: 'no chat by that name' });

    ctx.assert.equal(
      await run(`document.querySelector('#picklist .none').textContent`),
      'no chat matches · / finds a skill or agent',
      'it says where the skill is',
    );

    await snap('find-none');

    await ctx.fill('#pickq', '/');
    await ctx.waitFor(`document.querySelectorAll('#picklist .pkrow.skill').length >= 6`, { what: '/ the skills' });
    ctx.assert.equal(await count('#picklist .pkrow.chat'), 0, 'and no chat');
    ctx.assert.equal(await count('#picklist .pkhd'), 0, 'and no section heads');
    await ctx.fill('#pickq', '/release-notes');
    await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel.skill')`, { what: 'the skill selected' });
    ctx.assert.equal((await found())[0], 'skill release-notes', 'the best match leads');
    await snap('find');

    await run(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(
      `!document.querySelector('#pick').open && document.querySelector('#main').classList.contains('skills') && document.querySelector('#skpage .skpt h2')?.textContent === 'release-notes'`,
      { what: '⏎ opens its page' },
    );

    await ctx.key('KeyA');
    await ctx.waitFor(`!document.querySelector('#main').classList.contains('skills')`, { what: 'back to the chat' });
    await ctx.key('KeyL');
    await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
    ctx.assert.equal(await run(`document.querySelector('#pickscope').hidden`), true, 'no switch in the launcher');
    await ctx.fill('#pickq', '/pr-rev');

    await ctx.waitFor(`document.querySelector('#picklist .pkhd')?.textContent === 'Skills'`, {
      what: 'its Skills section',
    });

    ctx.assert.deepEqual(await found(), ['# Skills', 'skill pr-review']);
    await snap('launcher');
    await run(`document.querySelector('#pick').close()`);

    // ---- a card's menu ----
    const card = `#slist > .card[data-id="${grid.id}"]`;

    const box = await run(
      `(r => [r.left + 40, r.top + 12])(document.querySelector('${card}').getBoundingClientRect())`,
    );

    await ctx.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: box[0],
      y: box[1],
      button: 'right',
      clickCount: 1,
    });

    await ctx.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: box[0],
      y: box[1],
      button: 'right',
      clickCount: 1,
    });

    await ctx.waitFor(
      `[...document.querySelectorAll('#ctxm button')].some(row => row.textContent.startsWith('Make a skill from it'))`,
      { what: 'the card’s row' },
    );

    await run(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.startsWith('Make a skill from it')).click()`,
    );

    await ctx.waitFor(
      `document.querySelector('#sknew[open] [data-mode="chat"][aria-selected="true"]') && document.querySelector('#sknewchat').value === '${grid.id}'`,
      { what: 'New skill, from that chat' },
    );

    await run(`document.querySelector('#sknew').close()`);

    // dark, for the stills
    if (OUT) {
      await theme(true);
      await ctx.key('KeyA');
      await ctx.waitFor(`document.querySelector('#main').classList.contains('skills')`, { what: 'Skills, dark' });
      await press(`#sklist .skrow[data-id="${notesDir}"]`);
      await ctx.waitFor(`document.querySelector('#skpage .skmd h1, #skpage .skmd h2')`, { what: 'the page, dark' });
      await snap('page-dark');
    }

    // ---- described: a chat starts in the project with the words, and Skills gives the column back to it ----
    if (!(await run(`document.querySelector('#main').classList.contains('skills')`))) await ctx.key('KeyA');
    await ctx.waitFor(`document.querySelector('#main').classList.contains('skills')`, { what: 'Skills again' });
    await press('#skNew');
    await ctx.waitFor(`document.querySelector('#sknew[open] #sknewwords')`, { what: 'New skill, described' });
    await ctx.fill('#sknewwords', 'When a PR touches checkout/, run the payment fixtures against the sandbox');
    await run(`document.querySelector('#sknew form').requestSubmit()`);

    await ctx.waitFor(
      `!document.querySelector('#main').classList.contains('skills') && getComputedStyle(document.querySelector('#chat')).display !== 'none'`,
      { what: 'the column the new chat’s' },
    );

    let started = null;

    for (let attempt = 0; attempt < 50 && !started; attempt++) {
      started = ((await ctx.server.api('api/terminals')).body.terminals || []).find(
        term => term.cwd === SF && !term.shell,
      );

      if (!started) await ctx.sleep(200);
    }

    ctx.assert.ok(started, 'a claude started in the project');

    // ---- on a board reloaded with every project: the rail as ever, and the key opens it ----
    await ctx.settle();
    await board({ project: 'all' }, null);
    await ctx.key('KeyA');

    await ctx.waitFor(
      `document.querySelector('#main').classList.contains('skills') && document.querySelector('#sklist .skrow')`,
      { what: 'Skills after the reload' },
    );

    ctx.assert.equal(await shown('#rail'), true, 'the rail there too');
    await snap('reloaded');
    await ctx.key('KeyA');

    return { ok: true, groups };
  } finally {
    endBoard();
  }
}
