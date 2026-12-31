// A question answered from its node in Space (2026-11-24). The line that asks reaches the transcript only with its
// answer, so the node's pill and panel read the question off the chat's drawer, as Claude Code draws its select: the
// question, then numbered answers, a description under each. The pill counts the answers; pressed (or ⏎ on the node)
// the panel has the question and each answer whole; a digit, ⏎ on the ringed row or a click is that key on the
// drawer's socket. A permission prompt the same; an answer that wants words opens the chat. A chat asking in a terminal
// elsewhere: a pill saying where, no panel. Settings › Space › Answer from the node off: no pill.
// The drawer is a stand-in (`window.peixSpDrawer`): its xterm written by hand, its socket a recorder — what Claude Code
// draws is the input here, and the keys sent are what is checked: the number alone, whatever its screen shows next, or
// the next command, asked in the same words, would be answered by a key that was not for it. A question that took the
// place of the one drawn gets nothing. The panel's keys are its own: moved to ⌘F's box, a digit is the box's. An asking
// node has no ✓, nor does D tick it.
import { spawn } from 'node:child_process';
import { makeFixture, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { space: true, cards: 'compact' } };

const ESC = '\x1b';

const ASK = [
  `${ESC}[2m☐ Queue${ESC}[0m`,
  '',
  'Which queue should the invoice webhooks go on, given that billing already reads a Kafka topic?',
  '',
  `${ESC}[36m❯${ESC}[0m 1. SQS`,
  `     ${ESC}[2mManaged, at-least-once; the retries are ours${ESC}[0m`,
  '  2. Kafka topic',
  `     ${ESC}[2mThe one billing already reads${ESC}[0m`,
  '  3. Postgres table and a worker',
  `     ${ESC}[2mNo new infrastructure${ESC}[0m`,
  '  4. Type something.',
  '',
  `${ESC}[2mEnter to select · ↑/↓ to navigate · Esc to cancel${ESC}[0m`,
];

const PERM = [
  '╭──────────────────────────────────────────────────────────╮',
  '│ Bash command                                             │',
  '│                                                          │',
  '│   npm run migrate                                        │',
  '│   Run the migrations                                     │',
  '│                                                          │',
  '│ Do you want to proceed?                                  │',
  '│ ❯ 1. Yes                                                 │',
  "│   2. Yes, and don't ask again for npm run migrate        │",
  '│   3. No, and tell Claude what to do differently (esc)    │',
  '╰──────────────────────────────────────────────────────────╯',
];

// …and as Claude Code 2.1.358 draws one: what it is about between two dashed lines, the same words under every command
const command = (words, title = 'Touch a file') => [
  '  ⎿  $ an earlier line of the chat',
  '─'.repeat(100),
  ' Bash command',
  ` ${title}`,
  '',
  '╌'.repeat(100),
  ...words.map(line => ` ${line}`),
  '╌'.repeat(100),
  '',
  ' Do you want to proceed?',
  ' ❯ 1. Yes',
  "   2. Yes, and don't ask again for touch commands",
  '   3. No',
  '',
  ' tab to amend · esc to cancel',
];

export default async function (ctx) {
  const out = {};
  const now = Date.now();
  const cwd = ctx.fixture.chats[0].cwd;

  const sleeps = [0, 1].map(() => spawn('sleep', ['300'], { stdio: 'ignore' }));

  const asked = (index, title) => ({
    cwd,
    title,
    prompt: 'pick one',
    reply: 'One question.',
    at: new Date(now - 300_000 - index * 1000),
    live: { pid: sleeps[index].pid, startedAt: now - 3_600_000 },
    lines: id =>
      toolLines({
        id,
        cwd,
        name: 'AskUserQuestion',
        at: new Date(now - 60_000),
        input: {
          questions: [{ question: 'Which one?', header: 'Pick', options: [{ label: 'This' }, { label: 'That' }] }],
        },
      }),
  });

  let here = null; // the chat answered from its node
  const node = id => `document.querySelector('#spgrid .spt[data-id="${id}"]')`;

  const press = async sel => {
    // a hand's click, hit-testing and all
    const point = await ctx.evaluate(
      `(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`,
    );

    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });

    await ctx.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: point.x,
      y: point.y,
      button: 'left',
      clickCount: 1,
    });

    await ctx.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: point.x,
      y: point.y,
      button: 'left',
      clickCount: 1,
    });
  };

  const key = async (key, code, vk) => {
    await ctx.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
  };

  const panel = () =>
    ctx.evaluate(
      `(p => p && !p.hidden ? { q: p.querySelector('.spaq')?.textContent || '', opts: [...p.querySelectorAll('.spao')].map(o => [o.dataset.k, o.querySelector('span:last-child').firstChild.textContent, o.querySelector('small')?.textContent || '']) } : null)(document.querySelector('#spaskp'))`,
    );

  /** The select with its ring on `answer`, as Claude Code redraws it on a number. */
  const ringOn = (lines, answer) =>
    lines.map(line => {
      const match = /^(\s*│?\s?)(?:❯ | {2})(\d+)\. (.*)$/.exec(line.replace(/\x1b\[[0-9;]*m/g, ''));

      return match ? `${match[1]}${+match[2] === answer ? '❯ ' : '  '}${match[2]}. ${match[3]}` : line;
    });

  /** The stand-in drawer's screen, drawn anew; its socket a recorder of what was typed. A number redraws it: `next`, what
   *  the answer led to, or the ring on that answer, a select that did not take it. */
  const draw = (lines, next = null) => {
    const after = Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(answer => [answer, (next || ringOn(lines, answer)).join('\r\n')]),
    );

    return ctx.evaluate(`((m, first, after) => { m.ws.onmessage = null; try { m.ws.close(); } catch { /* closed already */ } const paint = s => { m.xt.reset(); m.xt.write(s); };
      m.ws = { readyState: 1, close() {}, send: d => { const x = JSON.parse(d); (window.__sent ||= []).push(x); if (after[x.d]) paint(after[x.d]); } };
      paint(first); return true; })(peix.spMini('tfake'), ${JSON.stringify(lines.join('\r\n'))}, ${JSON.stringify(after)})`);
  };

  /** What the panel says the question is about: its title, its lines, and a word where some of it is not on the screen. */
  const about = () =>
    ctx.evaluate(
      `(box => box && [box.querySelector('p')?.textContent, box.querySelector('pre').textContent, box.querySelector('pre + p')?.textContent || ''])(document.querySelector('#spaskp .askon'))`,
    );

  /** A screen drawn, its panel opened, and what it reads. */
  const read = async (lines, what) => {
    await draw(lines);
    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);
    await ctx.waitFor(`document.querySelectorAll('#spaskp .spao').length === 3`, { what });
    const said = { q: (await panel()).q, about: await about() };

    await ctx.settle();
    return said;
  };

  const sent = () => ctx.evaluate(`(window.__sent || []).map(m => m.t + ':' + m.d)`);

  try {
    const {
      chats: [shown, far],
    } = makeFixture(ctx.fixture.dir, [
      asked(0, 'Queue for invoice webhooks'),
      asked(1, 'Asked in a terminal elsewhere'),
    ]);

    here = shown;

    await ctx.waitFor(
      `peix.session('${here.id}')?.status === 'needs-input' && peix.session('${far.id}')?.status === 'needs-input'`,
      { what: 'both chats asking', timeout: 20000 },
    );

    await ctx.waitFor(`${node(far.id)}?.querySelector('.spask')`, { what: 'the pills' });

    out.far = await ctx.evaluate(
      `[${node(far.id)}.querySelector('.spask').className, ${node(far.id)}.querySelector('.spask').textContent]`,
    );

    ctx.assert.deepEqual(out.far, ['spask off', '? In a terminal elsewhere'], 'asked elsewhere: where, and no panel');

    await ctx.evaluate(
      `window.peixSpDrawer = { '${here.id}': { id: 'tfake', exited: null, cols: 100, rows: 30 } }; document.querySelector('#spfs .spf[data-k="ask"]').click(); document.querySelector('#spfs .spf[data-k="ask"]').click()`,
    );

    await ctx.waitFor(`peix.spMini('tfake') && ${node(here.id)}?.querySelector('.spask[data-tid="tfake"]')`, {
      what: 'its drawer read',
    });

    await draw(ASK);

    await ctx.waitFor(`${node(here.id)}.querySelector('.spask .spakn')?.textContent === '4 answers'`, {
      what: 'its pill, the answers counted off its screen',
    });

    await ctx.settle();

    // asking: no ✓ on its node, and D ticks nothing — Done would end its claude mid-question
    ctx.assert.equal(
      await ctx.evaluate(`!!${node(here.id)}.querySelector('.spdone')`),
      false,
      'an asking node has no ✓',
    );

    await ctx.evaluate(`${node(here.id)}.focus()`);
    await key('d', 'KeyD', 68);
    await ctx.sleep(400);
    ctx.assert.equal(await ctx.evaluate(`peix.session('${here.id}').done`), false, 'D on it ticks nothing');

    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);

    await ctx.waitFor(
      `!document.querySelector('#spaskp')?.hidden && document.querySelectorAll('#spaskp .spao').length === 4`,
      { what: 'its panel' },
    );

    out.ask = await panel();

    ctx.assert.deepEqual(
      out.ask,
      {
        q: 'Which queue should the invoice webhooks go on, given that billing already reads a Kafka topic?',
        opts: [
          ['1', 'SQS', 'Managed, at-least-once; the retries are ours'],
          ['2', 'Kafka topic', 'The one billing already reads'],
          ['3', 'Postgres table and a worker', 'No new infrastructure'],
          ['4', 'Type something.', ''],
        ],
      },
      'the question whole — wrapped rows one sentence, the tab header out —, each answer with its description',
    );

    out.inView = await ctx.evaluate(
      `(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(document.querySelector('#spaskp').getBoundingClientRect())`,
    );

    ctx.assert.equal(out.inView, true, 'the panel in the window');
    await ctx.shot('space-answer');
    await key('ArrowDown', 'ArrowDown', 40);

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#spaskp .spao.sel')?.dataset.k`),
      '2',
      '↓ rings the next',
    );

    await key('Enter', 'Enter', 13);
    await ctx.waitFor(`document.querySelector('#spaskp').hidden`, { what: '⏎: answered, the panel gone' });
    await ctx.sleep(1000);
    ctx.assert.deepEqual(await sent(), ['in:2'], 'the ringed answer’s number alone, on its drawer');
    ctx.assert.equal(await ctx.evaluate(`peix.state().current`), null, 'a plain answer opens nothing');

    // a permission prompt in a box, by ⏎ on its node and a click on a row
    await draw(PERM);

    await ctx.waitFor(`${node(here.id)}.querySelector('.spask .spakn')?.textContent === '3 answers'`, {
      what: 'the permission prompt’s pill',
    });

    await ctx.evaluate(`${node(here.id)}.focus()`);
    await key('Enter', 'Enter', 13);
    await ctx.waitFor(`document.querySelectorAll('#spaskp .spao').length === 3`, { what: '⏎ on the node: its panel' });
    out.perm = await panel();

    ctx.assert.deepEqual(
      out.perm,
      {
        q: 'npm run migrate Run the migrations\nDo you want to proceed?',
        opts: [
          ['1', 'Yes', ''],
          ['2', "Yes, and don't ask again for npm run migrate", ''],
          ['3', 'No, and tell Claude what to do differently (esc)', ''],
        ],
      },
      'out of its box: the command and the question, its three answers',
    );

    ctx.assert.equal(
      await ctx.evaluate(`peix.state().current`),
      null,
      '⏎ on an asking node: its question, not the chat',
    );

    await press('#spaskp .spao[data-k="1"]');
    await ctx.waitFor(`document.querySelector('#spaskp').hidden`, { what: 'a click: answered' });
    ctx.assert.deepEqual(await sent(), ['in:2', 'in:1']);

    // an answer that wants words: its key, then the chat open
    await draw(PERM);
    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);
    await ctx.waitFor(`document.querySelectorAll('#spaskp .spao').length === 3`, { what: 'the panel again' });
    await key('3', 'Digit3', 51);
    await ctx.waitFor(`peix.state().current === '${here.id}'`, { what: '“No, and tell Claude…”: the chat opened' });
    await ctx.sleep(300);

    ctx.assert.deepEqual(
      await sent(),
      ['in:2', 'in:1', 'in:3'],
      'an answer that wants words: the chat opened on its box',
    );

    // what each is about, as Claude Code 2.1.358 draws them: the command under its title, its own rules and numbers in it
    out.command = await read(
      command(
        ["│ cat > notes.md <<'END'", `│ ${'─'.repeat(40)}`, '│', '│ 1. one', '│ END', '│ rm -rf old'],
        'Write the notes',
      ),
      'a command',
    );

    ctx.assert.deepEqual(out.command, {
      q: 'Do you want to proceed?',
      about: [
        'Bash command · Write the notes',
        `cat > notes.md <<'END'\n${'─'.repeat(40)}\n\n1. one\nEND\nrm -rf old`,
        '',
      ],
    });

    await ctx.shot('space-answer-command');
    await key('Escape', 'Escape', 27);

    // …one its drawer has no room for is said to be longer
    out.cut = await read(command(['│ line 59', '│ END', '│ rm -rf old']).slice(6), 'a command cut');

    ctx.assert.deepEqual(out.cut.about, [
      'It starts above what its drawer shows: open the chat to read it whole.',
      'line 59\nEND\nrm -rf old',
      'It starts above what its drawer shows: open the chat to read it whole.',
    ]);

    await key('Escape', 'Escape', 27);

    // …a plan has a rule between it and its question; Claude's own question has a header, and nothing to be about
    out.plan = await read(
      [
        '▔'.repeat(100),
        '   Ready to code?',
        '',
        `  ${'╌'.repeat(96)}`,
        '   Plan',
        '',
        '   1. Do it',
        `  ${'╌'.repeat(96)}`,
        '',
        '',
        `  ${'─'.repeat(96)}`,
        '   Would you like to proceed?',
        '',
        '   ❯ 1. Yes, and use auto mode',
        '     2. Yes, manually approve edits',
        '     3. Tell Claude what to change',
      ],
      'a plan',
    );

    ctx.assert.deepEqual(out.plan, {
      q: 'Would you like to proceed?',
      about: ['Ready to code?', 'Plan\n\n1. Do it', ''],
    });

    await key('Escape', 'Escape', 27);

    // …one longer than its drawer scrolls within the dialog: what shows of it, and that it is not all
    const scrolled = (rows, { top = false, end = false }) => [
      '  ⎿  an earlier line of the chat',
      '▔'.repeat(100),
      ...(top ? ['   Ready to code?', '', `  ${'╌'.repeat(96)}`] : []),
      ...rows,
      ...(end ? [`  ${'╌'.repeat(96)}`, ''] : []),
      `  ${'─'.repeat(96)}`,
      '   Would you like to proceed?',
      '',
      '   ❯ 1. Yes, and use auto mode',
      '     2. Yes, manually approve edits',
      '     3. Tell Claude what to change',
    ];

    const arrow = (line, which) => `${line.padEnd(97)}${which}`;

    out.long = [];

    for (const [where, rows, ends] of /** @type {[string, string[], { top?: boolean, end?: boolean }][]} */ ([
      ['its top', ['   1. Do it', arrow('   2. Do more', '↓')], { top: true }],
      ['its middle', [arrow('   3. And that', '↑'), arrow('   4. Do the rest', '↓')], {}],
      ['its end', [arrow('   5. Last', '↑'), '   6. Drop the table'], { end: true }],
    ])) {
      out.long.push((await read(scrolled(rows, ends), where)).about);
      if (ends.top) await ctx.shot('space-answer-plan');
      await key('Escape', 'Escape', 27);
    }

    const rest = 'what its drawer shows: open the chat to read it whole.';

    ctx.assert.deepEqual(out.long, [
      ['Ready to code?', '1. Do it\n2. Do more', `It goes on below ${rest}`],
      [
        `It starts above and goes on below ${rest}`,
        '3. And that\n4. Do the rest',
        `It starts above and goes on below ${rest}`,
      ],
      [`It starts above ${rest}`, '5. Last\n6. Drop the table', `It starts above ${rest}`],
    ]);

    out.own = await read(
      [
        '─'.repeat(100),
        '  Ask  Queue   Regions   Submit',
        '',
        '  Which queue?',
        ...ASK.slice(4, 10),
        '',
        '  ↑/↓ to navigate',
      ],
      'a question of its own',
    );

    ctx.assert.deepEqual(out.own, { q: 'Which queue?', about: null });
    await key('Escape', 'Escape', 27);

    // a tool's of a plugin (lib/claude-mod/hooks/tools.mjs): what it would read is cut here, so it is the chat's to answer
    out.lent = await read(
      [
        '─'.repeat(100),
        '  Ask · Production',
        '',
        '  │ Read backend · production?',
        '  │ Claude says: To see which stay pending.',
        '  │',
        '  │   select id from orders',
        '  │',
        '  ❯ 1. Let me see it first',
        '    2. Yes, give it to Claude',
        '    3. No',
        '',
        '  ↑/↓ to navigate',
      ],
      'a tool’s question',
    );

    const before = (await sent()).length;

    await key('2', 'Digit2', 50);

    await ctx.waitFor(`/in the chat/.test(document.querySelector('.note')?.textContent)`, {
      what: 'where to answer it',
    });

    ctx.assert.equal((await sent()).length, before, 'nothing sent');
    await key('Escape', 'Escape', 27);

    // the number took the first of two commands, and the second is up in the same words: nobody's answer to it
    await draw(command(['touch first']), command(['touch second']));
    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);

    await ctx.waitFor(`document.querySelectorAll('#spaskp .spao').length === 3`, {
      what: 'the panel, the first of two commands',
    });

    await key('1', 'Digit1', 49);
    await ctx.waitFor(`(window.__sent || []).length === 4`, { what: 'its number' });
    await ctx.sleep(1200);
    ctx.assert.deepEqual((await sent()).slice(3), ['in:1'], 'one key for one question');

    // …nor is a press that comes once another command has taken the place of the one drawn, before the panel says so
    await draw(command(['touch first']));
    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);
    await ctx.waitFor(`document.querySelectorAll('#spaskp .spao').length === 3`, { what: 'the panel, a command' });

    await ctx.evaluate(
      `new Promise(done => { peix.spMini('tfake').xt.write(${JSON.stringify(`\x1bc${command(['touch second']).join('\r\n')}`)}, () => { document.querySelector('#spaskp .spao[data-k="1"]')?.click(); done(); }); })`,
    );

    await ctx.waitFor(`/something else now/.test(document.querySelector('.note')?.textContent)`, { what: 'why not' });
    ctx.assert.equal((await sent()).length, 4, 'nothing sent to the one that was not read');
    await key('Escape', 'Escape', 27);

    // words of yours unsent in the chat's prompt: it has the keys, no answer is ringed, and a number would join them
    const kept = command(['touch first']).map(line => line.replace('❯', ' '));

    await read(
      [...kept.slice(0, -1), '  Send or clear your message to answer · ctrl+s to stash', '❯ not in prod'],
      'held',
    );

    await key('1', 'Digit1', 49);

    await ctx.waitFor(`/A message of yours is in its prompt/.test(document.querySelector('.note')?.textContent)`, {
      what: 'why not',
    });

    ctx.assert.equal((await sent()).length, 4, 'nothing sent into your message');
    ctx.assert.equal(await ctx.evaluate(`document.querySelector('#spaskp').hidden`), false, 'nor is it answered');
    await key('Escape', 'Escape', 27);

    // one that takes several answers: a number only ticks one, so it is read here, and ⏎ opens the chat
    await draw([
      '─'.repeat(100),
      ' Ask · Regions',
      '',
      ' Which regions?',
      '',
      ' ❯ 1. [ ] Europe',
      '      This is Europe',
      '   2. [✔] Asia',
      '      This is Asia',
      '   3. [ ] Type something else',
      '      Submit',
      '',
      ' ↑/↓ to navigate · space to toggle · esc to cancel',
    ]);

    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);
    await ctx.waitFor(`document.querySelector('#spaskp .spapre')`, { what: 'its answers to read' });

    ctx.assert.deepEqual(
      await ctx.evaluate(
        `[document.querySelector('#spaskp .spaq').innerText, document.querySelector('#spaskp .spapre').innerText, document.querySelectorAll('#spaskp .spao').length]`,
      ),
      ['Which regions?', '[ ] Europe\n[✔] Asia\n[ ] Type something else', 0],
    );

    await ctx.settle();
    await ctx.shot('space-answer-several');
    await key('1', 'Digit1', 49);
    await ctx.sleep(600);
    ctx.assert.equal((await sent()).length, 4, 'nothing ticked');
    ctx.assert.equal(await ctx.evaluate(`document.querySelector('#spaskp').hidden`), false, 'nor is it answered');
    await key('Enter', 'Enter', 13);

    await ctx.waitFor(`document.querySelector('#spaskp').hidden && peix.state().current === '${here.id}'`, {
      what: '⏎: its chat',
    });

    // the keys moved away — ⌘F's box — take the panel down, and a digit typed there is the box's
    await draw(PERM);
    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);
    await ctx.waitFor(`document.querySelectorAll('#spaskp .spao').length === 3`, { what: 'the panel again' });
    await ctx.evaluate(`document.querySelector('#spq').focus()`);
    await ctx.waitFor(`document.querySelector('#spaskp').hidden`, { what: 'the keys in the find box: the panel down' });
    await key('2', 'Digit2', 50);
    await ctx.sleep(400);
    ctx.assert.equal((await sent()).length, 4, 'a digit in the find box answers nothing');

    await ctx.evaluate(
      `(b => { b.value = ''; b.dispatchEvent(new Event('input')); b.blur(); })(document.querySelector('#spq'))`,
    );

    // esc closes it; a screen that does not parse is shown as its text
    await draw(['Something Claude Code drew that is no select at all', '', '  not a question']);

    await ctx.waitFor(`${node(here.id)}.querySelector('.spask .spakn')?.textContent === 'Answer'`, {
      what: 'no answers read',
    });

    await press(`#spgrid .spt[data-id="${here.id}"] .spask`);

    await ctx.waitFor(`/no select at all/.test(document.querySelector('#spaskp .spapre')?.textContent || '')`, {
      what: 'its screen as text',
      timeout: 5000,
    });

    await key('Escape', 'Escape', 27);
    await ctx.waitFor(`document.querySelector('#spaskp').hidden`, { what: 'esc closed it' });

    // off in Settings › Space: no pill
    await ctx.evaluate(`document.querySelector('#askOn').click()`);

    await ctx.waitFor(`!${node(here.id)}.querySelector('.spask') && !${node(far.id)}.querySelector('.spask')`, {
      what: 'off: no pill',
    });

    ctx.assert.equal(await ctx.evaluate(`peix.prefs().spAnswer`), false);
    return out;
  } finally {
    for (const child of sleeps) child.kill();
  }
}
