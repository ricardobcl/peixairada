// A chat's Sub-agents tab: a row or ⇧⌘A opens it, one a chat. Its list — the team by name, then the rounds, the newest
// first, quiet ones leading, one another started under it, the older ones a line each — beside the agent picked: what
// was asked, its calls, its report, the PR it opened and the files it wrote. Its buttons type into the chat's Claude,
// unsent, and say why where they cannot; one that has ended is made a chat. The chats its Claude started, and that one,
// lead the list, and are rows under its card. A narrow pane has one side at a time; the tab outlives a reload; its × closes it.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { agentFiles, makeFixture, teamFiles, toolLines } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', fake: true, prefs: { cards: 'compact', cardsEven: true } };
const MIN = 60_000;

const word = content => ({
  isSidechain: true,
  type: 'assistant',
  timestamp: new Date().toISOString(),
  message: { role: 'assistant', content: [content], stop_reason: 'tool_use' },
});

const result = id => ({
  isSidechain: true,
  type: 'user',
  timestamp: new Date().toISOString(),
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] },
});

export default async function (ctx) {
  const now = Date.now();
  const root = realpathSync(tmpDir('peix-agt-'));

  for (const name of ['here', 'infra/lib']) mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, 'infra', 'lib', 'store.ts'), 'export {};\n');
  const leadId = randomUUID();
  const sleeps = [0, 1].map(() => spawn('sleep', ['300'], { stdio: 'ignore' }));
  const out = {};
  const text = sel => ctx.evaluate(`document.querySelector(${JSON.stringify(sel)})?.innerText`);
  const click = sel => ctx.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);

  const list = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#agv .agsl > div')].map(d => d.querySelector('.agsg') ? '# ' + d.innerText.replace(/\\s+/g, ' ').replace(/\\d\\d:\\d\\d/g, 'T').trim() : (d.querySelector('.agsw').style.getPropertyValue('--in') ? '> ' : '') + d.querySelector('.agsw').dataset.st + ' ' + d.querySelector('b').innerText).map(row => row.replace(/^undefined/, 'chat'))`,
    );

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        id: leadId,
        cwd: join(root, 'infra'),
        title: 'Split the upload service',
        prompt: 'split it, one agent a piece',
        reply: 'Sending agents out.',
        at: new Date(now - 300_000),
        live: { pid: sleeps[0].pid, startedAt: now - 600 * MIN },
      },
      {
        cwd: join(root, 'web'),
        title: 'Offline uploads, as a team',
        prompt: 'as a team',
        reply: 'Three teammates on it.',
        at: new Date(now - 400_000),
        live: { pid: sleeps[1].pid, startedAt: now - 600 * MIN },
      },
      {
        cwd: join(root, 'here'),
        title: 'In a drawer here',
        prompt: 'go',
        reply: 'Going.',
        at: new Date(now - 500_000),
      },
      {
        cwd: join(root, 'infra'),
        title: 'Port the old uploads',
        prompt: 'port them',
        reply: 'Half are over, in https://github.com/acme/infra/pull/14.',
        at: new Date(now - 600_000),
        lines: id => [
          {
            type: 'derived-from',
            v: 1,
            sessionId: id,
            sessions: [{ type: 'claude_code_session', id: leadId, via: 'launch', started: id }],
          },
        ],
      },
    ]);

    const [lead, team, here, child] = chats;

    const { files } = agentFiles({
      dir: ctx.fixture.dir,
      lead,
      agents: [
        { id: 'one', asked: 'Read the old service', ago: 200 * MIN, quiet: 190 * MIN, said: 'Read it.' },
        { id: 'two', asked: 'Name the pieces', ago: 180 * MIN, quiet: 170 * MIN, said: 'Three pieces.' },
        {
          id: 'r1',
          asked: 'Move the queue',
          ago: 160 * MIN,
          quiet: 150 * MIN,
          report: `Moved.\n\n${'It drains in order. '.repeat(60)}\n\nLast line.`,
        },
        {
          id: 'r2',
          asked: 'Move the store',
          ago: 159 * MIN,
          quiet: 149 * MIN,
          report: 'Moved too, to [the store](lib/store.ts).',
        },
        {
          id: 'done',
          asked: 'Write the queue’s client',
          prompt: 'Write a client for the queue. Open a PR.',
          ago: 40 * MIN,
          quiet: 18 * MIN,
          calls: [
            { name: 'Write', input: { file_path: join(root, 'infra', 'client.ts') }, res: { type: 'create' } },
            { name: 'Edit', input: { file_path: join(root, 'infra', 'index.ts') }, res: { filePath: 'index.ts' } },
            {
              name: 'Bash',
              input: { command: 'gh pr create --fill', description: 'Open the PR' },
              result: 'https://github.com/acme/infra/pull/12',
            },
          ],
          report: '## The client is in\n\nIt retries three times.',
        },
        { id: 'kid', asked: 'Check the retry rule', ago: 30 * MIN, quiet: 29 * MIN, parent: 'done', said: 'Three.' },
        { id: 'busy', asked: 'Test the client', ago: 20 * MIN, steps: ['Run the tests'] },
        { id: 'hush', asked: 'Load-test the queue', ago: 25 * MIN, quiet: 17 * MIN, steps: ['Ramp up'] },
      ],
    });

    teamFiles({
      dir: ctx.fixture.dir,
      lead: team,
      also: ['scribe'],
      mates: [
        { name: 'sync', summary: 'Drain the queue', told: ['Draining works.'], said: 'Waiting.' },
        { name: 'cache', summary: 'Keep the last hundred', work: 'Size it' },
      ],
    });

    const card = `#slist > .card[data-id="${lead.id}"]`;

    await ctx.waitFor(`!!document.querySelector('${card} [data-k="_all"]')`, { what: 'its line', timeout: 20000 });
    await click(`${card} [data-k="_all"]`);
    await ctx.waitFor(`!!document.querySelector('#agv .agsw[data-ag="busy"]')`, { what: 'the tab, from the card' });
    await click('#agv .agsw[data-ag="busy"]');

    await ctx.waitFor(
      `document.querySelector('#agv .agsw[data-ag="busy"]')?.getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#agv .tool').length >= 1`,
      { what: 'the agent picked' },
    );

    ctx.assert.equal(await ctx.evaluate(`window.peix.state().current`), lead.id, 'its chat open');

    ctx.assert.equal(
      await ctx.evaluate(
        `!document.querySelector('#log').hidden && document.querySelector('#log').parentElement !== document.querySelector('#agv').parentElement`,
      ),
      true,
      'the chat beside it, in the other half',
    );

    // beside the chat it is narrow: one side at a time
    const shown = sel => ctx.evaluate(`!!document.querySelector('${sel}').getClientRects().length`);

    ctx.assert.deepEqual([await shown('#agv .agsl'), await shown('#agv .agso')], [false, true]);
    await ctx.settle();
    await ctx.shot('agents-tab-narrow-one');
    await click('#agv .agsback');
    ctx.assert.deepEqual([await shown('#agv .agsl'), await shown('#agv .agso')], [true, false]);

    out.list = await list();

    ctx.assert.deepEqual(out.list, [
      '# Chats it started',
      'chat Port the old uploads',
      '# 4 agents since T · 2 done',
      'quiet Load-test the queue',
      'run Test the client',
      'done Write the queue’s client',
      '> done Check the retry rule',
      '# 2 agents T–T · all done Move the queue, +1 more',
      '# 2 sent one at a time T–T · all done Name the pieces, +1 more',
    ]);

    ctx.assert.match(await text('#agv .tbs'), /^1 at work\s+1 quiet\s+6 done\s+1 chat$/);
    await ctx.settle();
    await ctx.shot('agents-tab-narrow');

    // the one the list would have you look at first, never read while its side was out of sight, is read once picked
    await click('#agv .agsw[data-ag="hush"]');

    await ctx.waitFor(`/Ramp up/.test(document.querySelector('#agv .agvlog').innerText)`, {
      what: 'the first one read',
    });

    await click('#agv .agsback');

    // an older round opens where it stands
    await click('#agv [data-round="r1"]');

    ctx.assert.deepEqual((await list()).slice(7, 10), [
      '# 2 agents T–T · all done',
      'done Move the queue',
      'done Move the store',
    ]);

    await click('#agv [data-round="r1"]');

    // wide, both; ⇧⌘A from the tab fills the column
    const keyA = { key: 'A', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 12 };

    await ctx.evaluate(`document.activeElement.blur()`);
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', ...keyA });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...keyA });

    await ctx.waitFor(
      `!!document.querySelector('#agv .agsl').getClientRects().length && !!document.querySelector('#agv .agso').getClientRects().length`,
      { what: 'the list and the agent side by side' },
    );

    await ctx.waitFor(`/Load-test the queue/.test(document.querySelector('#agv .agvt').innerText)`, {
      what: 'the quiet one first, none picked',
    });

    await click('#agv .agsw[data-ag="done"]');

    await ctx.waitFor(`/It retries three times/.test(document.querySelector('#agv .agvlog').innerText)`, {
      what: 'its report',
    });

    out.head = await text('#agv .agvh');
    ctx.assert.match(out.head, /Write the queue’s client[\s\S]*done in 22m · 1k tokens[\s\S]*Ask it more…/);
    ctx.assert.match(out.head, /#12[\s\S]*\+ client\.ts[\s\S]*index\.ts/, 'its PR and its files');

    ctx.assert.deepEqual(
      await ctx.evaluate(`[...document.querySelectorAll('#agv .msg .who span:first-child')].map(s => s.textContent)`),
      ['The chat asked', 'Its report'],
      'not your words, nor the chat’s',
    );

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#agv [data-act="ask"]').title`),
      'Its chat runs outside the board, out of its reach',
      'off, and why',
    );

    await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);
    await ctx.settle();
    await ctx.shot('agents-tab-dark');

    // its reports: first words, the newest first; the rest on a press; a title goes to the agent
    await click('#agv [data-bar="reports"]');
    await ctx.waitFor(`document.querySelectorAll('#agv .agsa').length === 6`, { what: 'every report' });

    ctx.assert.deepEqual(
      await ctx.evaluate(`[...document.querySelectorAll('#agv .agsa h4 .agsto')].map(b => b.innerText)`),
      [
        'Write the queue’s client',
        'Check the retry rule',
        'Move the store',
        'Move the queue',
        'Name the pieces',
        'Read the old service',
      ],
    );

    ctx.assert.equal(await ctx.evaluate(`/Last line/.test(document.querySelector('#agv .agsr').innerText)`), false);
    await ctx.settle();
    await ctx.shot('agents-tab-reports');
    await click('#agv [data-more="r1"]');
    ctx.assert.equal(await ctx.evaluate(`/Last line/.test(document.querySelector('#agv .agsr').innerText)`), true);

    // a step of the chat draws the view, not its reports again; another editor does, for their links
    await ctx.evaluate(`{
      const { sanitize } = DOMPurify;
      window.drawn = [];
      DOMPurify.sanitize = (html, ...rest) => { window.drawn.push(html); return sanitize.call(DOMPurify, html, ...rest); };
    }`);

    const steps = toolLines({ id: lead.id, cwd: join(root, 'infra'), name: 'Bash', input: { command: 'make' } });

    appendFileSync(lead.file, `${steps.map(line => JSON.stringify(line)).join('\n')}\n`);

    await ctx.waitFor(`/make/.test(document.querySelector('#log .tool:last-of-type')?.textContent)`, {
      what: 'its step',
    });

    ctx.assert.deepEqual(await ctx.evaluate(`window.drawn.filter(html => /Moved|retries/.test(html))`), []);

    const link = `document.querySelector('#agv .agsr a[href$="/lib/store.ts"]')?.getAttribute('href')`;

    await ctx.waitFor(`/^vscode:/.test(${link})`, { what: 'the link of a file it wrote of' });
    await ctx.evaluate(`document.querySelector('#edPick [data-ed="zed"]').click()`);
    appendFileSync(lead.file, `${steps.map(line => JSON.stringify(line)).join('\n')}\n`);
    await ctx.waitFor(`/^zed:/.test(${link})`, { what: 'the link in the editor picked' });
    await ctx.evaluate(`document.querySelector('#edPick [data-ed="vscode"]').click()`);
    await ctx.evaluate(`document.documentElement.dataset.theme = 'light'`);
    await click('#agv .agsa .agsto');
    await ctx.waitFor(`!!document.querySelector('#agv .agso').getClientRects().length`, { what: 'the agent again' });
    await click('#agv .agsw[data-ag="kid"]');

    await ctx.waitFor(`/started by “Write the queue’s client”/.test(document.querySelector('#agv .agvh').innerText)`, {
      what: 'who started it',
    });

    // what one at work does next comes in; its report ends it, in the list too
    await click('#agv .agsw[data-ag="busy"]');
    await ctx.waitFor(`/Run the tests/.test(document.querySelector('#agv .agvlog').innerText)`, { what: 'its call' });

    for (const line of [
      result('toolu_x'),
      word({ type: 'tool_use', id: 'toolu_hb', name: 'SubagentHandback', input: { message: 'All green.' } }),
      result('toolu_hb'),
    ]) {
      appendFileSync(files.busy, `${JSON.stringify(line)}\n`);
    }

    await ctx.waitFor(
      `/All green/.test(document.querySelector('#agv .agvlog').innerText) && document.querySelector('#agv .agsw[data-ag="busy"]').dataset.st === 'done'`,
      { what: 'its report, and done in the list', timeout: 9000 },
    );

    ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#agv .msg.user').length`), 1, 'drawn once');

    // outlives a reload, on the agent it was on
    await ctx.reload();
    await ctx.openChat(lead.id);

    await ctx.waitFor(`/All green/.test(document.querySelector('#agv .agvlog')?.innerText || '')`, {
      what: 'the tab back, read again',
      timeout: 8000,
    });

    // a team, by name; one between jobs idle, told what it told
    await ctx.openChat(team.id);
    await ctx.waitFor(`window.peix.session('${team.id}')?.agentRows?.length === 3`, { what: 'the team' });
    await ctx.evaluate(`document.activeElement.blur()`);
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', ...keyA });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...keyA });
    await ctx.waitFor(`document.querySelectorAll('#agv .agsw').length === 3`, { what: 'the team’s list' });

    ctx.assert.deepEqual(await list(), [
      '# Team 3 teammates',
      'run cache · Keep the last hundred',
      'joined scribe',
      'idle sync · Drain the queue',
    ]);

    await click('#agv .agsw[data-st="idle"]');
    await ctx.waitFor(`/Draining works/.test(document.querySelector('#agv .agvlog').innerText)`, { what: 'its words' });
    ctx.assert.match(await text('#agv .agvlog'), /It told the chat/);
    await ctx.settle();
    await ctx.shot('agents-tab-team');

    // the chat its Claude started: a row under its card, and in its list, each the way to it
    ctx.assert.match(await text(`${card} .gsub .gsr`), /Port the old uploads\s*#14\s*started/);
    await ctx.openChat(lead.id);
    await ctx.waitFor(`!!document.querySelector('#agv [data-chat="${child.id}"]')`, { what: 'the child in the list' });
    await click(`#agv [data-chat="${child.id}"]`);
    await ctx.waitFor(`window.peix.state().current === '${child.id}'`, { what: 'the child opened' });

    // an agent that has ended, made a chat of its own: tied, and on the list too
    await ctx.openChat(lead.id);
    await click('#agv .agsw[data-ag="done"]');
    await ctx.waitFor(`!!document.querySelector('#agv [data-act="chat"]')`, { what: 'Make it a chat' });
    await click('#agv [data-act="chat"]');

    await ctx.waitFor(
      `(id => id !== '${lead.id}' && window.peix.session(id)?.links?.some(l => l.k === 'agent' && l.id === '${lead.id}'))(window.peix.state().current)`,
      { what: 'the new chat, open and tied', timeout: 15000 },
    );

    await ctx.waitFor(`document.querySelectorAll('${card} .gsub .gsr').length === 2`, { what: 'both under its card' });
    await ctx.settle();
    await ctx.shot('agents-tab-made');
    await ctx.openChat(team.id);

    // its × alone in its half; none open, a chat with no agent says so
    await click('.ptab[data-tab="agents"] .x');
    await ctx.waitFor(`document.querySelector('#agv').hidden`, { what: 'the tab closed' });

    // a chat that runs here: Tell it… types into its Claude, unsent
    await ctx.openChat(here.id);
    await ctx.evaluate(`document.querySelector('#termBtn').click()`);

    await ctx.waitFor(`window.peix.session('${here.id}')?.alive && !!window.peix.session('${here.id}')?.terminal`, {
      what: 'its claude in a drawer',
      timeout: 15000,
    });

    await ctx.sleep(1500); // past the fake claude's start: an agent from before it died with the one before

    agentFiles({
      dir: ctx.fixture.dir,
      lead: here,
      agents: [{ id: 'mine', asked: 'Count the rows', ago: MIN, steps: ['Count'] }],
    });

    await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${here.id}"] [data-k="mine"]')`, {
      what: 'its row',
      timeout: 15000,
    });

    await click(`#slist > .card[data-id="${here.id}"] [data-k="mine"]`);
    await ctx.waitFor(`!!document.querySelector('#agv [data-act="tell"]:not(.off)')`, { what: 'Tell it…, on' });
    await click('#agv [data-act="tell"]');

    await ctx.waitFor(`/Tell the agent “Count the rows”:/.test(window.peix.screen())`, {
      what: 'typed into its drawer',
      timeout: 6000,
    });

    ctx.assert.equal(await ctx.evaluate(`/replied/i.test(window.peix.screen())`), false, 'and not sent');
    return out;
  } finally {
    for (const child of sleeps) child.kill();
  }
}
