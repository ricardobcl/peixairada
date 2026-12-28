// Slack in the chat itself (2026-12-27), on the real Claude Code: the plugin the board gives a drawer's claude
// (lib/claude-mod, server/slack/inchat.mjs) draws the thread it read and the message it drafted under their calls, a long
// thread folded; Send… is two presses and the board's own send; a Slack link pressed shows its thread under the message,
// asked of the chat's connector when it was not read, and the page opens it when the chat cannot. The line under the
// drawer is gone. Switched off, the cards go. A lab of its own (lib/reallab.mjs): no API, nothing spent, a made-up
// connector (fakeslack.mjs). No Claude Code here, or one too old, and it says so and passes.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realLab } from '../../lib/reallab.mjs';
import { waitFor } from '../../lib/testserver.mjs';
import { threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { chatLines, replyLines, toolLines } from '../fixture.mjs';

const lab = realLab();
const [DARK, LIGHT] = ['#24221f', '#e9e6df']; // the cards' ground (lib/claude-mod/hooks/colors.mjs)
const fake = name => fileURLToPath(new URL(`../fakes/${name}`, import.meta.url));
const plan = join(lab.dir, 'plan.json');
const log = join(lab.dir, 'loop.log');
const slack = join(lab.dir, 'slack.json');
const prs = join(lab.dir, 'prs.json');
const id = randomUUID();
const at = minutes => new Date(Date.now() - 3_600_000 + minutes * 60_000);
const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const linkOf = ts => `https://acme.slack.com/archives/${place.id}/p${ts.replace('.', '')}`;

const PR = 'https://github.com/acme/widgets/pull/412';

const short = [
  {
    who: 'Noor Haddad',
    at: at(0),
    text: `The refund of order 1182 is stuck since *Friday*, <@U0RUIMOTA0|Rui Mota> can you look? :pray:\n• the customer wrote twice\n• see <${PR}|widgets#412>`,
    reactions: [['eyes', 2]],
    attached: [['refund 1182.pdf', 'application/pdf', '155.6 KB']],
  },
  { who: 'Ana Prado', at: at(4), text: 'Looking. The provider answered `409` twice, so our retry gave up' },
  { who: 'Ana Prado', at: at(5), text: 'I will ask them' },
  { who: 'Noor Haddad', at: at(9), text: 'ok, the customer asks again today' },
];

const long = Array.from({ length: 9 }, (_, index) => ({
  who: index % 2 ? 'Ana Prado' : 'Rui Mota',
  at: at(1 + index),
  text: `Step ${index + 1} of the rollout is ${index % 2 ? 'done' : 'next'}`,
}));

const unread = [
  { who: 'Ines Vale', at: at(-20), text: 'Is the ledger job slow for anyone else?' },
  { who: 'Rui Mota', at: at(-15), text: 'Yes, since the index went' },
];

const lost = tsOf(at(-30));
const words = 'found it: the retry stops at the second 409\nfix is up, the refund goes out today';

const read = (thread, when) =>
  toolLines({
    id,
    cwd: lab.proj,
    name: 'mcp__claude_ai_Slack__slack_read_thread',
    input: { channel_id: place.id, message_ts: tsOf(thread[0].at) },
    result: threadSaid(thread, { place }),
    toolUseResult: [{ type: 'text', text: threadSaid(thread, { place }) }],
    at: when,
  });

const drafted = (message, when) => {
  const result = JSON.stringify({
    channel_link: `https://acme.slack.com/archives/${place.id}`,
    channel_info: { channel_id: place.id, name: place.name, is_dm: false },
  });

  return toolLines({
    id,
    cwd: lab.proj,
    name: 'mcp__claude_ai_Slack__slack_send_message_draft',
    input: { channel_id: place.id, thread_ts: tsOf(short[0].at), message },
    result,
    toolUseResult: [{ type: 'text', text: result }],
    at: when,
  });
};

const said = (prompt, reply, when) => chatLines({ id, cwd: lab.proj, prompt, reply, at: when });

if (lab.bin) {
  const lines = [
    ...said(`check ${linkOf(tsOf(short[0].at))}`, 'Reading the thread first.', at(20)),
    ...read(short, at(21)),
    ...drafted('looking into it', at(22)),
    ...replyLines({ id, cwd: lab.proj, text: 'The retry stops at the second 409.', at: at(23) }),
    ...drafted(words, at(24)),
    ...said('and the rollout?', 'Let me see.', at(26)),
    ...read(long, at(27)),
    ...replyLines({ id, cwd: lab.proj, text: 'Step 9 is next.', at: at(28) }),
    ...said(`later: ${linkOf(tsOf(unread[0].at))} and ${linkOf(lost)}`, 'Noted.', at(30)),
  ];

  let parent = null;

  for (const line of /** @type {{uuid?: string, parentUuid?: string}[]} */ (lines)) {
    if (!line.uuid) continue;
    line.parentUuid = parent;
    parent = line.uuid;
  }

  writeFileSync(
    join(lab.cfg, 'projects', lab.proj.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`),
    `${lines.map(line => JSON.stringify(line)).join('\n')}\n`,
  );

  writeFileSync(slack, JSON.stringify({ [`${place.id}:${tsOf(unread[0].at)}`]: { place, messages: unread } }));
  const setup = join(lab.cfg, '.claude.json');

  writeFileSync(
    setup,
    JSON.stringify({
      ...JSON.parse(readFileSync(setup, 'utf8')),
      mcpServers: {
        claude_ai_Slack: {
          type: 'stdio',
          command: process.execPath,
          args: [fake('fakeslack.mjs')],
          env: { FAKESLACK: slack },
        },
      },
    }),
  );
}

writeFileSync(plan, '[]');

writeFileSync(
  prs,
  JSON.stringify({ 'acme/widgets#412': { state: 'OPEN', title: 'Retry', reviewDecision: 'APPROVED' } }),
);

export const meta = {
  server: true,
  env: { ...lab.env, FAKEGH_PRS: prs, LOOP_BIN: fake('fakeloop.mjs'), FAKELOOP_PLAN: plan, FAKELOOP_LOG: log },
};

export default async function (ctx) {
  if (!lab.bin || basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) < 0) {
    ctx.log('no Claude Code new enough installed here: nothing checked');
    return { skipped: 'no Claude Code' };
  }

  const { assert } = ctx;
  const ROWS = `window.peix.screen(0).map(row => row.replace(/\\u00a0/g, ' '))`; // a button's words are held together

  const has = (text, what = text, timeout = 8000) =>
    ctx.waitFor(`${ROWS}.some(row => row.includes(${JSON.stringify(text)}))`, { what, timeout });

  const gone = (text, what) =>
    ctx.waitFor(`!${ROWS}.some(row => row.includes(${JSON.stringify(text)}))`, { what, timeout: 8000 });

  /** The pointer on words in the terminal. */
  const point = async text => {
    const spot = await ctx.evaluate(`(() => {
      const rows = ${ROWS};
      const at = rows.findIndex(row => row.includes(${JSON.stringify(text)}));
      const screen = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
      const { cols, rows: high } = window.peix.grid(0);
      return { x: screen.left + (rows[at].indexOf(${JSON.stringify(text)}) + 2.5) * screen.width / cols, y: screen.top + (at + 0.5) * screen.height / high };
    })()`);

    for (const dx of [-9, 0]) {
      await ctx.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: spot.x + dx,
        y: spot.y,
        button: 'none',
        buttons: 0,
      });

      await ctx.sleep(60);
    }
  };

  /** A press of the mouse on words in the terminal; ⌥ held or not. `on`: words the pointer is on first; `skip`: columns
   *  into the text, where a shorter one stands elsewhere too. */
  const press = async (text, { alt = false, on = '', skip = 0 } = {}) => {
    if (on) {
      await point(on);
      await has(text);
    }

    const find = () =>
      ctx.evaluate(`(() => {
        const rows = ${ROWS};
        const at = rows.findIndex(row => row.includes(${JSON.stringify(text)}));
        const screen = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
        const { cols, rows: high } = window.peix.grid(0);
        return at < 0 ? null : { x: screen.left + (rows[at].indexOf(${JSON.stringify(text)}) + ${skip + 2.5}) * screen.width / cols, y: screen.top + (at + 0.5) * screen.height / high };
      })()`);

    // the screen still: a card that opened moves what is under it, and may have the drawer under the header
    let spot = null;

    for (let same = 0; same < 3;) {
      await ctx.sleep(150);
      const now = await find();

      same = now && spot && now.x === spot.x && now.y === spot.y ? same + 1 : 0;
      spot = now;
      assert.ok(spot, `“${text}” on the screen`);
    }

    const mouse = (type, buttons, dx = 0) =>
      ctx.send('Input.dispatchMouseEvent', {
        type,
        x: spot.x + dx,
        y: spot.y,
        button: buttons === null ? 'none' : 'left',
        buttons: buttons || 0,
        clickCount: buttons === null ? 0 : 1,
        modifiers: alt ? 1 : 0,
      });

    // xterm drops the link under the pointer when its row is drawn again: moved onto it until the pointer says it is on one
    for (let attempt = 0; ; attempt++) {
      await mouse('mouseMoved', null, attempt % 2 ? 0 : -20);
      await mouse('mouseMoved', null);
      await ctx.sleep(80);

      const on = await ctx.evaluate(`!!document.querySelector('#termBody .xterm-screen.xterm-cursor-pointer')`);

      if (on || !text.startsWith('https:')) break;
      assert.ok(attempt < 50, `the pointer on the link ${text}`);
    }

    await mouse('mousePressed', 1);
    await mouse('mouseReleased', 0);
  };

  const config = slackSet =>
    ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slack: slackSet }),
    });

  // tall enough for every card at once
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1700,
    height: 1300,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await config({});
  await ctx.waitFor(`window.peix?.sessions().some(s => s.id === '${id}')`, { what: 'the lab chat' });
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);
  await has('4 messages', 'the thread its Claude read', 15_000);
  await ctx.waitFor(`window.peix.session('${id}')?.terminal?.inChat`, { what: 'the plugin heard by the board' });
  await has('Open in Slack', 'the board’s news heard: the workspace is its word');
  await has('@you', 'your id read off the connector’s own words');
  await ctx.settle();
  await ctx.shot('1-cards');

  const screen = async () => (await ctx.evaluate(ROWS)).join('\n');
  const first = await screen();

  assert.match(first, /#payments +4 messages[^]* NH {2}Noor Haddad {2}(?:yesterday )?\d\d:\d\d\n/);
  assert.match(first, /stuck since Friday, @you can you look\? 🙏/);
  assert.match(first, /• the customer wrote twice/);
  await has('widgets#412 ✓ approved', 'the PR it names, and where it stands');
  assert.match(first, /▣ refund 1182\.pdf {2}155\.6 KB/);
  assert.match(first, /👀 2/);

  assert.match(
    first,
    /Ana Prado {2}(?:yesterday |today )?\d\d:\d\d\n +Looking\. The provider answered {2}409 {2}twice[^\n]*\n +I will ask them/,
  );

  assert.match(first, / Draft {3}to #payments, in the thread/);
  assert.match(first, /fix is up, the refund goes out today/);
  assert.doesNotMatch(first, /looking into it/, 'the draft written over has no card');
  assert.equal(await ctx.evaluate(`document.querySelector('#slkline').hidden`), true, 'no line under the drawer');

  // in the board's look, whatever Claude Code's own theme is
  const card = () =>
    ctx.evaluate(`(() => {
      const { active } = window.peix.xt(0).buffer;
      const row = ${ROWS}.findIndex(one => one.includes('4 messages'));

      return '#' + active.getLine(active.viewportY + row).getCell(4).getBgColor().toString(16).padStart(6, '0');
    })()`);

  const look = async (scheme, ground) => {
    await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await waitFor(async () => (await card()) === ground, { what: `the card in the ${scheme} look` });
  };

  assert.equal(await card(), LIGHT);
  await look('dark', DARK);
  await ctx.settle();
  await ctx.shot('1-cards-dark');
  await look('light', LIGHT);

  // a long thread, folded
  assert.match(first, /Step 1 of the rollout[^]*6 more messages ▾[^]*Step 8 of the rollout[^]*Step 9 of the rollout/);
  assert.doesNotMatch(first, /Step 4 of the rollout/);
  await press('6 more messages');
  await has('Step 4 of the rollout', 'the thread whole');
  await ctx.shot('2-whole');
  await press('Fold ▴');
  await gone('Step 4 of the rollout', 'the thread folded again');

  // a link of a message: its thread, asked of the connector, under it; again, and it goes
  await press(linkOf(tsOf(unread[0].at)));
  await has('Is the ledger job slow for anyone else?', 'the thread the link names');
  await ctx.shot('3-link');
  await press(linkOf(tsOf(unread[0].at)));
  await gone('Is the ledger job slow for anyone else?', 'the thread put away');
  await press(linkOf(lost));
  await has('Slack did not give the thread', 'why a thread cannot be shown');
  await press(linkOf(lost));
  await gone('Slack did not give the thread', 'that line put away');

  // one whose card is there: the card itself
  await press(linkOf(tsOf(short[0].at)));
  await gone('Looking. The provider answered', 'the card folded to its line');
  await press('Show ▾');
  await has('Looking. The provider answered', 'the card back');

  // out of the chat: ⌥, and the card's own button
  await ctx.evaluate(`window.__opened = []; window.open = url => (window.__opened.push(url), null); 0`);
  await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
  await press(linkOf(tsOf(unread[0].at)), { alt: true });
  await ctx.waitFor(`window.__opened.length === 1`, { what: '⌥ opens it outside' });
  await press('Open in Slack');
  await ctx.waitFor(`window.__opened.length === 2`, { what: 'the button opens it outside' });

  assert.deepEqual(await ctx.evaluate(`window.__opened`), [linkOf(tsOf(unread[0].at)), linkOf(tsOf(short[0].at))]);

  // the pointer on a message: what can be done with it, there alone
  assert.doesNotMatch(await screen(), /Give to Claude/);
  await point('ok, the customer asks again today');
  await has('Give to Claude', 'what a message offers');
  assert.equal((await screen()).match(/Give to Claude/g).length, 1, 'on the one under the pointer');
  await ctx.shot('4-message');
  await press('Claude   Open', { on: 'ok, the customer asks again today', skip: 8 });
  await ctx.waitFor(`window.__opened.length === 3`, { what: 'the message opened in Slack' });

  assert.equal(
    await ctx.evaluate(`window.__opened[2]`),
    `${linkOf(tsOf(short[3].at))}?thread_ts=${tsOf(short[0].at)}&cid=${place.id}`,
  );

  await press('Give to Claude', { on: 'ok, the customer asks again today' });
  await ctx.waitFor(`document.querySelector('#give').open`, { what: 'the board’s sheet' });

  assert.match(
    await ctx.evaluate(`document.querySelector('#giveText').value`),
    /^Noor Haddad, #payments, \d\d:\d\d in Slack:\n> ok, the customer asks again today\nhttps:\/\/acme\.slack\.com\//,
  );

  await ctx.shot('5-give');
  await ctx.evaluate(`document.querySelector('#give').close()`);
  await ctx.waitFor(`!document.querySelector('#give').open`);

  // Send… asks once more; Enter, typed for the prompt, is no yes
  const sends = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length : 0);

  await press(' Send  ');
  await has('Send to #payments now', 'the second press asked for, by where it goes');
  await ctx.shot('6-sure');
  await ctx.type('');
  await ctx.sleep(1000);
  assert.equal(sends(), 0, 'Enter sends nothing');
  await press('Not yet');
  await has(' Send  ', 'taken back');

  // refused, then sent: once
  writeFileSync(
    plan,
    JSON.stringify([{ match: 'slack_send_message', answer: { sent: false, trouble: 'no connector here' } }]),
  );

  await press(' Send  ');
  await has('Send to #payments now');
  await ctx.sleep(700);
  await press('Send to #payments now');
  await has('no connector here', 'why it was not sent', 15_000);
  assert.equal(sends(), 1);

  writeFileSync(
    plan,
    JSON.stringify([
      {
        match: 'slack_send_message',
        answer: { sent: true },
        ms: 1500,
        calls: [
          {
            name: 'mcp__claude_ai_Slack__slack_send_message',
            input: { channel_id: place.id, message: words, thread_ts: tsOf(short[0].at) },
            result: JSON.stringify({
              message_link: `${linkOf(tsOf(at(40)))}?thread_ts=${tsOf(short[0].at)}&cid=${place.id}`,
            }),
          },
        ],
      },
    ]),
  );

  await press(' Send  ');
  await has('Send to #payments now');
  await ctx.sleep(700);
  await press('Send to #payments now');
  await has('on its way to #payments', 'that it goes');
  await ctx.shot('7-going');
  await has('✓ Sent to #payments · ', 'that it went', 15_000);
  await ctx.shot('8-sent');
  assert.equal(sends(), 2);
  assert.doesNotMatch(await screen(), / Send {2}| Copy /, 'nothing left to press but its link');

  // the board's server started again: the plugin finds it, proves it and asks on
  await ctx.server.restart();

  await waitFor(
    async () => (await ctx.server.post('api/slack/show', { chat: id, url: linkOf(tsOf(unread[0].at)) })).body.shown,
    { what: 'the plugin back with the server', timeout: 15_000, every: 500 },
  );

  await has('Is the ledger job slow for anyone else?', 'the thread, by a press after the restart');

  // Slack off: Claude Code's own rows
  await config(null);
  await gone('#payments', 'the cards');
  await has('Called claude_ai_Slack', 'Claude Code’s own rows');
  await config({});
  await has('#payments', 'the cards back');
  return { ok: true };
}
