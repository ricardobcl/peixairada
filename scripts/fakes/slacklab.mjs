// A chat about Slack on the real Claude Code, with a made-up connector (fakeslack.mjs): two threads its Claude read, a
// draft written twice, and links of threads it did not read. For the scenarios on the board's plugin in a drawer
// (slack-inchat-real.mjs, slack-cards-real.mjs). A lab of its own (lib/reallab.mjs): no API, nothing spent.
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realLab } from '../../lib/reallab.mjs';
import { chatLines, replyLines, toolLines } from '../fixture.mjs';
import { threadSaid, tsOf } from './slackwords.mjs';

const lab = realLab();
const fake = name => fileURLToPath(new URL(`./${name}`, import.meta.url));

export const plan = join(lab.dir, 'plan.json');
export const log = join(lab.dir, 'loop.log');
const slack = join(lab.dir, 'slack.json');
const prs = join(lab.dir, 'prs.json');

export const id = randomUUID();
export const at = minutes => new Date(Date.now() - 3_600_000 + minutes * 60_000);
export const place = { id: 'C0PAYMENTS1', kind: 'channel', name: 'payments' };
export const linkOf = ts => `https://acme.slack.com/archives/${place.id}/p${ts.replace('.', '')}`;

export const PR = 'https://github.com/acme/widgets/pull/412';

export const short = [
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

export const unread = [
  { who: 'Ines Vale', at: at(-20), text: 'Is the ledger job slow for anyone else?' },
  { who: 'Rui Mota', at: at(-15), text: 'Yes, since the index went' },
];

export const lost = tsOf(at(-30));
export const words = 'found it: the retry stops at the second 409\nfix is up, the refund goes out today';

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

export const labMeta = {
  server: true,
  env: { ...lab.env, FAKEGH_PRS: prs, LOOP_BIN: fake('fakeloop.mjs'), FAKELOOP_PLAN: plan, FAKELOOP_LOG: log },
};

/** Whether a Claude Code the plugin was made for is installed here. */
export const labFit = () => !!lab.bin && basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) >= 0;
