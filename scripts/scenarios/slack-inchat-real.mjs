// Slack in the chat itself (2026-12-27), on the real Claude Code: the plugin the board gives a drawer's claude
// (lib/claude-mod, server/slack/inchat.mjs) draws the thread it read and the message it drafted under their calls, a long
// thread folded; Send… is two presses and the board's own send. The line under the drawer is gone. Switched off, the cards
// go. A lab of its own (lib/reallab.mjs): no API, nothing spent. No Claude Code here, or one too old, and it says so and
// passes.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realLab } from '../../lib/reallab.mjs';
import { threadSaid, tsOf } from '../fakes/slackwords.mjs';
import { chatLines, replyLines, toolLines } from '../fixture.mjs';

const lab = realLab();
const fake = name => fileURLToPath(new URL(`../fakes/${name}`, import.meta.url));
const plan = join(lab.dir, 'plan.json');
const log = join(lab.dir, 'loop.log');
const id = randomUUID();
const at = minutes => new Date(Date.now() - 3_600_000 + minutes * 60_000);
const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
const linkOf = ts => `https://acme.slack.com/archives/${place.id}/p${ts.replace('.', '')}`;

const short = [
  { who: 'Noor Haddad', at: at(0), text: 'The refund of order 1182 is stuck since *Friday*, can someone look?' },
  { who: 'Ana Prado', at: at(4), text: 'Looking. The provider answered 409 twice, so our retry gave up' },
  { who: 'Noor Haddad', at: at(9), text: 'ok, the customer asks again today' },
];

const long = Array.from({ length: 9 }, (_, index) => ({
  who: index % 2 ? 'Ana Prado' : 'Rui Mota',
  at: at(1 + index),
  text: `Step ${index + 1} of the rollout is ${index % 2 ? 'done' : 'next'}`,
}));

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
}

writeFileSync(plan, '[]');

export const meta = {
  server: true,
  env: { ...lab.env, LOOP_BIN: fake('fakeloop.mjs'), FAKELOOP_PLAN: plan, FAKELOOP_LOG: log },
};

export default async function (ctx) {
  if (!lab.bin || basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) < 0) {
    ctx.log('no Claude Code new enough installed here: nothing checked');
    return { skipped: 'no Claude Code' };
  }

  const { assert } = ctx;

  const has = (text, what = text, timeout = 8000) =>
    ctx.waitFor(`window.peix.screen(0).some(row => row.includes(${JSON.stringify(text)}))`, { what, timeout });

  const gone = (text, what) =>
    ctx.waitFor(`!window.peix.screen(0).some(row => row.includes(${JSON.stringify(text)}))`, { what, timeout: 8000 });

  /** A press of the mouse on words in the terminal. */
  const press = async text => {
    const find = () =>
      ctx.evaluate(`(() => {
        const rows = window.peix.screen(0);
        const at = rows.findIndex(row => row.includes(${JSON.stringify(text)}));
        const screen = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
        const { cols, rows: high } = window.peix.grid(0);
        return at < 0 ? null : { x: screen.left + (rows[at].indexOf(${JSON.stringify(text)}) + 2.5) * screen.width / cols, y: screen.top + (at + 0.5) * screen.height / high };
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

    const mouse = (type, buttons) =>
      ctx.send('Input.dispatchMouseEvent', {
        type,
        x: spot.x,
        y: spot.y,
        button: buttons === null ? 'none' : 'left',
        buttons: buttons || 0,
        clickCount: buttons === null ? 0 : 1,
      });

    await mouse('mouseMoved', null);
    await mouse('mousePressed', 1);
    await mouse('mouseReleased', 0);
  };

  const config = slackSet =>
    ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slack: slackSet }),
    });

  await config({});
  await ctx.waitFor(`window.peix?.sessions().some(s => s.id === '${id}')`, { what: 'the lab chat' });
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);
  await has('Slack thread · #payments · 3 messages', 'the thread its Claude read', 15_000);
  await ctx.waitFor(`window.peix.session('${id}')?.terminal?.inChat`, { what: 'the plugin heard by the board' });
  await has('[ Open in Slack ]', 'the board’s news heard: the workspace is its word');
  await ctx.settle();
  await ctx.shot('1-cards');

  const screen = async () => (await ctx.screen()).join('\n');
  const first = await screen();

  assert.match(first, /Ana Prado \d\d:\d\d {2}Looking\. The provider answered 409 twice/);
  assert.match(first, /Slack draft · #payments, in the thread/);
  assert.match(first, /fix is up, the refund goes out today/);
  assert.doesNotMatch(first, /looking into it/, 'the draft written over has no card');
  assert.equal(await ctx.evaluate(`document.querySelector('#slkline').hidden`), true, 'no line under the drawer');

  // a long thread, folded
  assert.match(first, /Step 1 of the rollout[^]*\[ 6 more \][^]*Step 8 of the rollout[^]*Step 9 of the rollout/);
  assert.doesNotMatch(first, /Step 4 of the rollout/);
  await press('6 more');
  await has('Step 4 of the rollout', 'the thread whole');
  await ctx.shot('2-whole');
  await press('[ Fold ]');
  await gone('Step 4 of the rollout', 'the thread folded again');

  // out of the chat, by the card's own button
  await ctx.evaluate(`window.__opened = []; window.open = url => (window.__opened.push(url), null); 0`);
  await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
  await press('[ Open in Slack ]');
  await ctx.waitFor(`window.__opened.length === 1`, { what: 'the button opens it outside' });
  assert.deepEqual(await ctx.evaluate(`window.__opened`), [linkOf(tsOf(short[0].at))]);

  // Send… asks once more; Enter, typed for the prompt, is no yes
  const sends = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length : 0);

  await press('[ Send… ]');
  await has('[ Send it now ]', 'the second press asked for');
  await has('It goes to #payments as you', 'where it goes');
  await ctx.shot('4-sure');
  await ctx.type('');
  await ctx.sleep(1000);
  assert.equal(sends(), 0, 'Enter sends nothing');
  await press('[ Not yet ]');
  await has('[ Send… ]', 'taken back');

  // refused, then sent: once
  writeFileSync(
    plan,
    JSON.stringify([{ match: 'slack_send_message', answer: { sent: false, trouble: 'no connector here' } }]),
  );

  await press('[ Send… ]');
  await has('[ Send it now ]');
  await ctx.sleep(700);
  await press('[ Send it now ]');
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

  await press('[ Send… ]');
  await has('[ Send it now ]');
  await ctx.sleep(700);
  await press('[ Send it now ]');
  await has('On its way', 'that it goes');
  await has('in the thread · sent ', 'that it went', 15_000);
  await ctx.shot('5-sent');
  assert.equal(sends(), 2);
  assert.doesNotMatch(await screen(), /\[ Send…|\[ Copy \]/, 'nothing left to press but its link');

  // Slack off: Claude Code's own rows
  await config(null);
  await gone('Slack thread ·', 'the cards');
  await has('Called claude_ai_Slack', 'Claude Code’s own rows');
  await config({});
  await has('Slack thread · #payments', 'the cards back');
  return { ok: true };
}
