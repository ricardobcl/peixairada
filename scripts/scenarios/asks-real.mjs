// What the real Claude Code asks, answered from outside its chat (2026-12-31): a permission, a question with choices and a
// short plan, each read off its drawer in the sitting (home/sitting.js), pressed by its number, and checked by what Claude
// is told. The other scenarios of an answer from outside draw these screens themselves, so a Claude Code that draws
// them otherwise fails here alone: run it before a release and as Claude Code updates. A lab of its own (lib/reallab.mjs),
// its API made up. No Claude Code here, or one too old, and it is skipped.
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { labChat, realLab } from '../../lib/reallab.mjs';
import { fakeApi } from '../fakes/fakeapi.mjs';

const QUESTION = {
  question: 'Which queue should the webhooks go on?',
  header: 'Queue',
  multiSelect: false,
  options: ['SQS', 'Kafka', 'Postgres'].map(label => ({ label, description: `About ${label}` })),
};

let planned = false;

const api = await fakeApi((said, { messages }) => {
  const tool = (name, input) => [{ type: 'tool_use', name, input }];

  if (/^touch it$/m.test(said)) return tool('Bash', { command: 'touch made-by-bash', description: 'Touch a file' });
  if (/^which one$/m.test(said)) return tool('AskUserQuestion', { questions: [QUESTION] });
  if (/^plan first$/m.test(said)) return tool('EnterPlanMode', {});

  // in plan mode, the plan is a file Claude Code names, and then put to you
  if (/^now the plan$/m.test(said)) {
    const file = /(\/\S+\/plans\/[\w-]+\.md)/.exec(JSON.stringify(messages))?.[1];

    planned = true;
    return tool('Write', { file_path: file, content: '# The plan\n\n1. Delete the old table\n2. Rename the queue\n' });
  }

  if (planned) {
    planned = false;
    return tool('ExitPlanMode', {});
  }

  return null;
});

const lab = realLab({ api: api.url, settings: { permissions: { defaultMode: 'default' } } });
const fit = !!lab.bin && basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) >= 0;
const id = labChat(lab, 1);

export const meta = { server: true, env: lab.env, prefs: { cards: 'compact' } };

export default async function (ctx) {
  if (!fit) return { skipped: 'no Claude Code' };

  const { assert } = ctx;
  const until = (test, what) => ctx.waitFor(test, { what, timeout: 20_000 });
  const status = `window.peix.session('${id}').status`;

  await until(`window.peix?.sessions().some(chat => chat.id === '${id}')`, 'the lab chat');
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);

  const say = async words => {
    await ctx.openChat(id);
    await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
    await ctx.type(words);
  };

  /** What it asks, as the sitting has it, once `answers` of its answers begin as these do. */
  const asked = async (what, answers) => {
    await until(`${status} === 'needs-input'`, `${what}: it asks`);
    await ctx.key('Digit0');
    await until(`document.querySelector('#home .sitgo')`, `${what}: the sitting offered`);
    await ctx.evaluate(`document.querySelector('#home .sitgo').click()`);

    const offered = `[...document.querySelectorAll('#sit .sito')].map(row => row.innerText.replace(/\\s+/g, ' ').trim())`;

    await until(
      `(rows => ${JSON.stringify(answers)}.every((answer, index) => rows[index]?.startsWith(answer)))(${offered})`,
      `${what}: its answers, by their numbers`,
    );

    await ctx.settle();
    await ctx.shot(what);

    return ctx.evaluate(
      `(sit => ({ question: sit.querySelector('.sitq')?.innerText, about: sit.querySelector('.askon')?.innerText || '' }))(document.querySelector('#sit'))`,
    );
  };

  /** The answer's number pressed; the words Claude was sent for it. */
  const press = async (what, key) => {
    const from = api.heard.length;

    await ctx.sleep(600); // a question that came up by itself is looked at before it is answered
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    for (let wait = 0; api.heard.length === from && wait < 100; wait++) await ctx.sleep(100);
    assert.ok(api.heard.length > from, `${what}: Claude heard the answer`);
    await until(`${status} !== 'needs-input' && ${status} !== 'working'`, `${what}: the turn over`);
    await ctx.evaluate(`document.querySelector('#sit').open && document.querySelector('#sit').close()`);
    return api.heard[from];
  };

  await say('touch it');
  const permission = await asked('permission', ['1 Yes', '2 Yes']);

  assert.match(permission.question, /^Do you want to proceed\?/);
  assert.match(permission.about, /touch made-by-bash/, 'the command it is about');
  assert.equal(existsSync(join(lab.proj, 'made-by-bash')), false);
  await press('permission', '1');
  assert.equal(existsSync(join(lab.proj, 'made-by-bash')), true, 'yes, and it ran');

  await say('which one');
  const choice = await asked('choice', ['1 SQS', '2 Kafka', '3 Postgres']);

  assert.equal(choice.question, QUESTION.question);
  assert.match(await press('choice', '2'), /Kafka/, 'the second one is what Claude is told');

  await say('plan first');
  await until(`window.peix.screen(0).some(row => row.includes('Entered plan mode'))`, 'plan mode');
  await until(`${status} !== 'working'`, 'the turn over');
  await say('now the plan');
  const plan = await asked('plan', ['1 Yes', '2 Yes, manually approve edits']);

  assert.match(plan.about, /1\. Delete the old table\s+2\. Rename the queue/, 'the plan, to be read there');
  assert.match(await press('plan', '2'), /approved/i, 'approved');

  return { claude: basename(lab.bin), heard: api.heard.length };
}
