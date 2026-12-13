// Skills' Agents tab on the made-up board: the switch in Skills' head; the agents grouped as the skills are — the
// project's (a subfolder read too), yours, a plugin's, Claude Code's own from the chat's listing —, a name the project
// takes from yours struck through; an agent's page — its words, its facts, its line in the listing, its runs per chat —;
// the run at work now opening its agent's tab; its file edited in the page; a new one begun blank, from a card's menu, and described;
// what is off in a file said; the off switch read from the settings; what the agents' listing costs; the tab
// remembered when Skills opens again; Find (⌥⌘K) finding an agent and opening its page. Stills to LOOK_OUT when set.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chat, chats, endBoard, kit, PAGE, SF } from '../readme/board.mjs';
import { agentCallLines, agentFiles, agentListingLine, agentNoteLine } from '../fixture.mjs';

export { meta } from '../readme/board.mjs';

const claudeDir = dirname(dirname(dirname(chats[0].file)));
const kitDir = join(dirname(claudeDir), 'kit');

const agent = (file, front, body = 'You do the thing, and say what you found.') => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `---\n${front}\n---\n\n${body}\n`);
};

const reviewerFile = join(SF, '.claude', 'agents', 'reviewer.md');

agent(
  reviewerFile,
  'name: reviewer\ndescription: Reviews the diff against main and lists what to fix, risks first. Use after a change, before a PR.\ntools: Read, Grep, Bash(git diff *)\nmodel: sonnet\ncolor: purple\nskills:\n  - release-notes',
  '# Reviewing\n\nRead the diff against main. List what to fix, **risks first**, nits last.\n\n## What to check\n\n- the tests cover the change\n- nothing logs a secret\n',
);

agent(
  join(SF, '.claude', 'agents', 'checks', 'a11y.md'),
  'name: a11y-auditor\ndescription: Checks the components against WCAG\ncolor: green\nbackground: true',
);

agent(join(SF, '.claude', 'agents', 'messy.md'), 'name: Messy\ndisallowed-tools: Bash\ncolor: teal');
agent(join(claudeDir, 'agents', 'reviewer.md'), 'name: reviewer\ndescription: Your own reviewer, for every project');
agent(join(claudeDir, 'agents', 'scout.md'), 'name: scout\ndescription: Reads only: maps the code\nmodel: haiku');

agent(
  join(kitDir, 'agents', 'review', 'deep.md'),
  'name: deep\ndescription: A slow, thorough review\nhooks:\n  Stop: []\npermissionMode: acceptEdits',
);

mkdirSync(join(claudeDir, 'plugins'), { recursive: true });

writeFileSync(
  join(claudeDir, 'plugins', 'installed_plugins.json'),
  JSON.stringify({ version: 2, plugins: { 'kit@acme-market': [{ scope: 'user', installPath: kitDir }] } }),
);

writeFileSync(join(claudeDir, 'settings.json'), JSON.stringify({ enabledPlugins: { 'kit@acme-market': true } }));
mkdirSync(join(SF, '.claude'), { recursive: true });

writeFileSync(join(SF, '.claude', 'settings.local.json'), JSON.stringify({ permissions: { deny: ['Agent(scout)'] } }));

// the grid's chat: its listing — Claude Code's own and the project's —, two reviews, a background search with its notice
const grid = chat('Dark mode for the product grid');
const at = new Date(Date.now() - 30 * 60_000);
const later = minutes => new Date(at.getTime() + minutes * 60_000);

const first = agentCallLines({
  id: grid.id,
  cwd: SF,
  type: 'reviewer',
  asked: 'Review the grid diff',
  agentId: 'r1',
  tokens: 41200,
  ms: 95_000,
  tools: 14,
  at: later(2),
});

const second = agentCallLines({
  id: grid.id,
  cwd: SF,
  type: 'reviewer',
  asked: 'Review the fix',
  agentId: 'r2',
  tokens: 18300,
  ms: 40_000,
  tools: 6,
  at: later(9),
});

const search = agentCallLines({
  id: grid.id,
  cwd: SF,
  type: 'Explore',
  asked: 'Find the theme tokens',
  agentId: 'e1',
  bg: true,
  at: later(4),
});

appendFileSync(
  grid.file,
  `${[
    agentListingLine({
      id: grid.id,
      cwd: SF,
      at,
      agents: [
        ['claude', 'Catch-all for any task', '*'],
        ['Explore', 'Read-only search across many files', 'All tools except Edit, Write'],
        ['general-purpose', 'Researches, searches code and runs multi-step tasks', '*'],
        ['Plan', 'Software architect: plans the change step by step', 'All tools except Edit, Write'],
        [
          'reviewer',
          'Reviews the diff against main and lists what to fix, risks first.',
          'Read, Grep, Bash(git diff *)',
        ],
        ['a11y-auditor', 'Checks the components against WCAG', '*'],
        ['kit:review:deep', 'A slow, thorough review', '*'],
      ],
      builtin: ['claude', 'Explore', 'general-purpose', 'Plan'],
    }),
    ...first.lines,
    ...search.lines,
    agentNoteLine({
      id: grid.id,
      cwd: SF,
      tool: search.tool,
      asked: 'Find the theme tokens',
      at: later(6).toISOString(),
      usage: { tokens: 26800, tools: 9, ms: 61_000 },
    }),
    ...second.lines,
  ]
    .map(line => JSON.stringify(line))
    .join('\n')}\n`,
);

// a live chat in the project with the reviewer at work now
const retry = chat('Retry declined payments');

agentFiles({
  dir: claudeDir,
  lead: retry,
  agents: [
    { id: 'rv1', kind: 'reviewer', asked: 'Review the retry change', ago: 3 * 60_000, steps: ['Read the diff'] },
  ],
});

const OUT = process.env.LOOK_OUT || '';

export default async function (ctx) {
  const { theme, scale, board } = kit(ctx);
  const run = js => ctx.evaluate(js);
  const press = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const text = sel => run(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);

  const fact = name =>
    run(
      `[...document.querySelectorAll('#skpage .skfacts div')].find(div => div.querySelector('dt').textContent === ${JSON.stringify(name)})?.querySelector('dd').textContent ?? null`,
    );

  const snap = async name => {
    if (!OUT) return;
    await ctx.settle();
    await ctx.sleep(300);
    const response = await ctx.send('Page.captureScreenshot', { format: 'png' });

    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `agents-${name}.png`), Buffer.from(response.result.data, 'base64'));
  };

  const open = async (id, name) => {
    await press(`#sklist .skrow[data-id="${id}"]`);

    await ctx.waitFor(`document.querySelector('#skpage .skpt h2')?.textContent === ${JSON.stringify(name)}`, {
      what: `${name}’s page`,
    });
  };

  try {
    await scale(1);
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });
    await theme(false);
    await board({ theme: 'graphite', cards: 'compact', cardsEven: true });
    await press('#shead h2 .repo'); // the list narrowed to storefront: the library follows the project in view
    await ctx.waitFor(`window.peix.prefs().project === ${JSON.stringify(SF)}`, { what: 'storefront in view' });

    // ---- Skills, then its Agents tab ----
    await press('#rail [data-place="skills"]');
    await ctx.waitFor(`document.querySelector('#sklist .skg')`, { what: 'Skills open' });
    ctx.assert.equal(await text('#skhd [aria-selected="true"]'), 'Skills', 'the skills first');
    await press('#skhd [data-kind="agents"]');

    await ctx.waitFor(
      `document.querySelector('#skhd [data-kind="agents"]').getAttribute('aria-selected') === 'true' && document.querySelector('#sklist .skg[data-g="a-personal"]') && !document.querySelector('#skpage .skover .skmute')?.textContent.includes('Reading')`,
      { what: 'the agents, their runs read' },
    );

    const groups = await run(
      `[...document.querySelectorAll('#sklist .skg .skgt')].map(button => button.firstChild.nextSibling.textContent.trim())`,
    );

    ctx.assert.deepEqual(
      groups,
      ['This project', 'Yours', 'kit', 'Built into Claude Code'],
      'grouped by where each lives',
    );

    ctx.assert.deepEqual(
      await run(
        `[...document.querySelectorAll('#sklist .skg[data-g^="a-project"] ~ .skrow')].slice(0, 3).map(row => row.querySelector('.skn').textContent)`,
      ),
      ['a11y-auditorbackground', 'Messy', 'reviewer'],
      'the project’s, a subfolder’s among them',
    );

    ctx.assert.equal(await text('#skhd .n'), '10', 'six on disk and the listing’s four built-ins, claude among them');

    ctx.assert.equal(
      await run(`document.querySelector('#skNew').getAttribute('aria-label')`),
      'New agent',
      '+ per tab',
    );

    await snap('overview');

    // ---- an agent's page ----
    await open(reviewerFile, 'reviewer');
    await ctx.waitFor(`document.querySelector('#skpage .skmd h1')`, { what: 'its prompt' });

    ctx.assert.deepEqual(
      [await fact('Tools'), await fact('Model'), await fact('Preloads')],
      ['Read Grep Bash(git diff *)', 'sonnet', 'release-notes'],
    );

    ctx.assert.match(await fact('Runs'), /^2 since .* · 60k tokens · 1 min each$/, 'its runs, their tokens and time');
    ctx.assert.match(await fact('Shadows'), /reviewer \(Yours\)/, 'it takes the name from yours');
    ctx.assert.match(await fact('Off switch'), /none in storefront — Agent\(reviewer\)/, 'the off switch, said');

    ctx.assert.match(
      await text('#skpage .skaline'),
      /What Claude sees - reviewer: Reviews the diff/,
      'its listing line',
    );

    await ctx.waitFor(`document.querySelector('#skpage .skanow [data-arow="rv1"]')`, { what: 'the run at work now' });
    ctx.assert.match(await text('#skpage .skanow'), /At work now 1.*Review the retry change.*Retry declined/);
    await snap('page');

    await press('#skpage .sktabs [data-atab="runs"]');
    await ctx.waitFor(`document.querySelectorAll('#skpage .skarun').length === 2`, { what: 'its runs, per chat' });

    ctx.assert.match(
      await text('#skpage .skaruns .skuse'),
      /Product grid follows the dark theme.*2 runs · 60k tokens/,
      'the chat, its runs and their tokens',
    );

    ctx.assert.match(await text('#skpage .skarun'), /Review the fix.*18k tokens.*40 s.*6 tools/, 'the newest first');
    await snap('runs');

    // ---- edited here, as a skill is: what Claude sees of it as you type, saved over the hash it opened ----
    await press('#skpage .sktabs [data-atab="prompt"]');
    await ctx.waitFor(`document.querySelector('#skpage [data-aact="edit"]')`, { what: 'Edit' });
    await press('#skpage [data-aact="edit"]');

    await ctx.waitFor(`document.activeElement === document.querySelector('#skpage .skedstack textarea')`, {
      what: 'its file in the editor, with the keys',
    });

    ctx.assert.match(
      await text('#skpage .skedsees .line'),
      /^- reviewer: Reviews the diff against main.*\(Tools: Read, Grep, Bash\(git diff \*\)\)$/,
      'its line in the listing, as typed',
    );

    await run(
      `(area => area.setSelectionRange(area.value.length, area.value.length))(document.querySelector('#skpage .skedstack textarea'))`,
    );

    await ctx.send('Input.insertText', { text: '- the changelog has a line\n' });
    await ctx.waitFor(`!document.querySelector('#skpage [data-ed="save"]').disabled`, { what: 'something to save' });
    await snap('edit');
    await press('#skpage [data-ed="save"]');

    await ctx.waitFor(
      `!document.querySelector('#skpage .sked') && document.querySelector('#skpage .skmd li:nth-child(3)')`,
      {
        what: 'saved, its prompt read again',
      },
    );

    ctx.assert.match(readFileSync(reviewerFile, 'utf8'), /- nothing logs a secret\n+- the changelog has a line\n$/);

    // ---- the run at work: its agent's tab beside its chat, Skills giving the column back ----
    await press('#skpage .skanow [data-arow="rv1"]');

    await ctx.waitFor(
      `!document.querySelector('#main').classList.contains('skills') && document.querySelector('#log').dataset.sid === ${JSON.stringify(retry.id)} && !document.querySelector('#agv').hidden`,
      { what: 'its agent’s tab, beside its chat' },
    );

    ctx.assert.match(await text('#agv .agvh'), /Review the retry change/);

    await ctx.waitFor(`/Read the diff|gone/.test(document.querySelector('#agv .agvlog').textContent)`, {
      what: 'what it does',
    });

    await snap('agent-tab');
    ctx.assert.match(await text('#agv .agvlog'), /Read the diff/, 'its transcript, read-only');
    await ctx.key('KeyA');
    await ctx.waitFor(`document.querySelector('#main').classList.contains('skills')`, { what: 'Skills again' });
    await open(reviewerFile, 'reviewer');

    // ---- what is off in a file; yours, shadowed; the deny rule; a plugin's; Claude Code's own ----
    await open(join(SF, '.claude', 'agents', 'messy.md'), 'Messy');

    const health = await run(`[...document.querySelectorAll('#skpage .skhealth li')].map(li => li.textContent)`);

    for (const word of [
      'no description: Claude has nothing to pick it by',
      'named Messy: a name is lowercase letters, digits and hyphens',
      'disallowed-tools: Claude Code reads disallowedTools',
      'colour teal: Claude Code knows red, orange, yellow, green, cyan, blue, purple, pink',
    ]) {
      ctx.assert.ok(health.includes(word), `said: ${word} — ${JSON.stringify(health)}`);
    }

    ctx.assert.equal(
      await run(
        `document.querySelector('#sklist .skrow[data-id="${join(claudeDir, 'agents', 'reviewer.md')}"]').classList.contains('shadow')`,
      ),
      true,
      'yours, struck through',
    );

    await open(join(claudeDir, 'agents', 'scout.md'), 'scout');

    ctx.assert.match(
      await fact('Off switch'),
      /Agent\(scout\) in its settings\.local\.json/,
      'refused here, and where',
    );

    await open(join(kitDir, 'agents', 'review', 'deep.md'), 'kit:review:deep');

    ctx.assert.ok(
      (await run(`[...document.querySelectorAll('#skpage .skhealth li')].map(li => li.textContent)`)).includes(
        'hooks: Claude Code ignores it in a plugin’s agent',
      ),
      'what a plugin’s agent may not set',
    );

    await open('builtin-agent:Explore', 'Explore');

    ctx.assert.match(
      await text('#skpage .skpane'),
      /Claude Code’s own.*- Explore: Read-only search/,
      'its line, read-only',
    );

    ctx.assert.match(await fact('Runs'), /^1 since .* · 27k tokens/, 'its background run, from its notice');

    // ---- what the listing costs ----
    await press('#skBudget');
    await ctx.waitFor(`document.querySelector('#skpage .skbud h3')`, { what: 'the cost' });
    ctx.assert.match(await text('#skpage .skbud h3'), /storefront.*characters.*7 agents/);
    await snap('cost');

    // ---- the tab is remembered: ⌥⌘A away and back opens Agents ----
    await ctx.key('KeyA');
    await ctx.waitFor(`!document.querySelector('#main').classList.contains('skills')`, { what: 'back to the chat' });
    await ctx.key('KeyA');
    await ctx.waitFor(`document.querySelector('#main').classList.contains('skills')`, { what: 'Skills again' });
    ctx.assert.equal(await text('#skhd [aria-selected="true"]'), 'Agents', 'the tab used last');
    ctx.assert.equal(await run(`window.peix.prefs().skTab`), 'agents');
    await ctx.key('KeyA');
    await ctx.waitFor(`!document.querySelector('#main').classList.contains('skills')`, { what: 'the chat again' });

    // ---- Find (⌥⌘K): an agent beside the skills and chats, ⏎ its page ----
    await ctx.key('KeyK');
    await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'Find' });
    await ctx.fill('#pickq', 'a11y-aud');
    await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel.skill')`, { what: 'the agent, found' });
    ctx.assert.match(await text('#picklist .pkrow.sel.skill'), /a11y-auditor.*agent · storefront/);

    await run(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(
      `!document.querySelector('#pick').open && document.querySelector('#skpage .skpt h2')?.textContent === 'a11y-auditor'`,
      { what: '⏎ opens its page' },
    );

    // ---- and back to the skills, as they were ----
    await press('#skhd [data-kind="skills"]');
    await ctx.waitFor(`document.querySelector('#sklist .skg[data-g="personal"]')`, { what: 'the skills again' });
    ctx.assert.equal(await run(`window.peix.prefs().skTab`), 'skills');

    // ---- a new agent, begun blank: its file in the project, open here to write ----
    await press('#skhd [data-kind="agents"]');
    await press('#skNew');
    await ctx.waitFor(`document.querySelector('#sknew[open]')`, { what: 'New agent' });
    ctx.assert.equal(await text('#sknew header b'), 'New agent');
    await press('#sknew [data-mode="blank"]');
    await ctx.fill('#sknewname', 'release-checker');
    await ctx.fill('#sknewdesc', 'Checks a release before it is tagged. Use when asked to cut a release.');
    await snap('new');
    await run(`document.querySelector('#sknew form').requestSubmit()`);

    await ctx.waitFor(
      `!document.querySelector('#sknew').open && document.querySelector('#skpage .skpt h2')?.textContent === 'release-checker'`,
      { what: 'begun, and its page' },
    );

    ctx.assert.match(
      readFileSync(join(SF, '.claude', 'agents', 'release-checker.md'), 'utf8'),
      /^---\nname: release-checker\ndescription: "Checks a release/,
    );

    await ctx.waitFor(`document.activeElement === document.querySelector('#skpage .skedstack textarea')`, {
      what: 'in the editor, with the keys',
    });

    await ctx.key('KeyA');
    await ctx.waitFor(`!document.querySelector('#main').classList.contains('skills')`, { what: 'the chat again' });

    // ---- a card's menu: an agent from that chat ----
    const card = `#slist > .card[data-id="${grid.id}"]`;

    const box = await run(
      `(r => [r.left + 40, r.top + 12])(document.querySelector('${card}').getBoundingClientRect())`,
    );

    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', { type, x: box[0], y: box[1], button: 'right', clickCount: 1 });
    }

    const row = `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.startsWith('Make an agent from it'))`;

    await ctx.waitFor(`!!${row}`, { what: 'the card’s row' });
    await run(`${row}.click()`);

    await ctx.waitFor(
      `document.querySelector('#sknew[open] [data-mode="chat"][aria-selected="true"]') && document.querySelector('#sknewchat').value === '${grid.id}' && document.querySelector('#sknew header b').textContent === 'New agent'`,
      { what: 'New agent, from that chat' },
    );

    await run(`document.querySelector('#sknew').close()`);

    // ---- described: a chat starts in the project with your words ----
    await run(`(() => {
      window.peixPosts = [];
      const fetchWas = window.fetch;
      window.fetch = (url, opts) => {
        if (String(url).includes('/api/terminals') && opts?.method === 'POST') window.peixPosts.push(String(opts.body));
        return fetchWas(url, opts);
      };
    })()`);

    await ctx.key('KeyA');
    await ctx.waitFor(`document.querySelector('#main').classList.contains('skills')`, { what: 'Skills again' });
    await press('#skNew');
    await ctx.waitFor(`document.querySelector('#sknew[open] #sknewwords')`, { what: 'New agent, described' });
    await ctx.fill('#sknewwords', 'Check the grid’s contrast in both themes and list what fails');
    await run(`document.querySelector('#sknew form').requestSubmit()`);

    await ctx.waitFor(
      `!document.querySelector('#main').classList.contains('skills') && window.peixPosts.some(body => body.includes('Make a new Claude Code agent'))`,
      { what: 'a chat started with the words' },
    );

    const asked = JSON.parse(await run(`window.peixPosts.find(body => body.includes('Make a new Claude Code agent'))`));

    ctx.assert.equal(asked.cwd, SF, 'in the project');

    ctx.assert.match(
      asked.prompt,
      /for this project, in .*\/\.claude\/agents\. What it should do, in my words:\n\nCheck the grid’s contrast/,
    );

    if (OUT) {
      await ctx.key('KeyA');
      await theme(true);
      await open(reviewerFile, 'reviewer');
      await snap('page-dark');
    }

    return { groups, health };
  } finally {
    endBoard();
  }
}
