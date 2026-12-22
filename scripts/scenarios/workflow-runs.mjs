// A workflow's run in its chat's Sub-agents tab: its agents under the phase each is in, a phase not reached yet said so, a
// run that is over a line that opens; who failed and why; nothing to ask of an agent its script holds. The card counts the
// ones out. A chat whose claude is gone has its runs there still.
import { spawn } from 'node:child_process';
import { makeFixture, runFiles } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', fake: true, prefs: { cards: 'compact', cardsEven: true } };
const MIN = 60_000;

export default async function (ctx) {
  const now = Date.now();
  const sleep = spawn('sleep', ['300'], { stdio: 'ignore' });
  const click = sel => ctx.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);

  const list = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#agv .agsl > div > *')].map(el => el.innerText.replace(/\\s+/g, ' ').replace(/\\d\\d:\\d\\d/g, 'T').replace(/ \\d+[smh]$/, '').trim())`,
    );

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd: '/tmp/acme/infra',
        title: 'Port the uploads',
        prompt: 'port them, with a workflow',
        reply: 'The run is on.',
        at: new Date(now - 200_000),
        live: { pid: sleep.pid, startedAt: now - 600 * MIN },
      },
      {
        cwd: '/tmp/acme/web',
        title: 'Reviewed by a workflow',
        prompt: 'review it',
        reply: 'Nothing wrong.',
        at: new Date(now - 300_000),
      },
    ]);

    const [lead, past] = chats;

    const review = {
      dir: ctx.fixture.dir,
      id: 'wf_review-1',
      name: 'review-changes',
      said: 'Review then verify',
      phases: ['Review', 'Verify'],
      status: 'completed',
      agents: [
        { id: 'bugs', asked: 'review:bugs', phase: 'Review', ago: 20 * MIN, said: 'No bugs.' },
        { id: 'perf', asked: 'review:perf', phase: 'Review', ago: 20 * MIN, why: 'API Error: 400 made up' },
        { id: 'sure', asked: 'verify', phase: 'Verify', ago: 10 * MIN, said: 'Sure.' },
      ],
    };

    runFiles({ ...review, lead });
    runFiles({ ...review, lead: past, id: 'wf_review-2' });

    runFiles({
      dir: ctx.fixture.dir,
      lead,
      id: 'wf_port-1',
      name: 'port-files',
      said: 'Port each file, then test',
      phases: ['Port', 'Test', 'Tidy up'],
      agents: [
        { id: 'one', asked: 'port:upload.ts', phase: 'Port', ago: 3 * MIN, said: 'Ported.' },
        { id: 'two', asked: 'port:queue.ts', phase: 'Port', ago: 3 * MIN, prompt: 'Port queue.ts.', steps: ['Run it'] },
      ],
    });

    const card = `.card[data-id="${lead.id}"]`;

    await ctx.waitFor(`window.peix.session('${lead.id}')?.agents === 1`, { what: 'the one out, counted' });

    await ctx.waitFor(`document.querySelector('${card} .chip.agents')?.innerText === '1 agent'`, {
      what: 'on its card',
    });

    await ctx.openChat(lead.id);
    await click(`${card} .chip.agents`);
    await ctx.waitFor(`document.querySelectorAll('#agv .agsw').length === 2`, { what: 'the run at work' });
    await ctx.settle();
    await ctx.shot('workflow-runs');

    ctx.assert.deepEqual(await list(), [
      'port-files workflow · since T · 1 done',
      'Port 1 of 2 done',
      'port:queue.ts Run it at work',
      'port:upload.ts Ported. done',
      'Test not yet',
      'Tidy up not yet',
      'review-changes workflow · T–T · 2 done, 1 failed Review then verify',
    ]);

    ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#agv [data-act]').length`), 0, 'nothing to ask');

    await click('#agv [data-round="wf_review-1"]');
    await click('#agv .agsw[data-ag="perf"]');

    await ctx.waitFor(`/made up/.test(document.querySelector('#agv .agvh')?.innerText || '')`, {
      what: 'why it failed',
    });

    ctx.assert.equal(await ctx.evaluate(`document.querySelector('#agv [data-act]')?.dataset.act`), 'chat');
    await ctx.settle();
    await ctx.shot('workflow-runs-over');

    await ctx.openChat(past.id);
    await ctx.waitFor(`window.peix.session('${past.id}').runs === 1`, { what: 'the past one’s, read' });
    ctx.assert.equal(await ctx.evaluate(`window.peix.session('${past.id}').agents`), 0);
  } finally {
    sleep.kill();
  }
}
