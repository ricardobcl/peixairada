// A Jira token whose year is over: the chats' tickets went, and only Settings › Jira said why. What this checks: the
// status bar says it by itself; a click opens Settings › Jira, with Jira's own words; a new token pasted there, the word
// goes and the ticket is on its card.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { startFakeJira } from '../fakes/fakejira.mjs';
import { makeFixture } from '../fixture.mjs';

const box = tmpDir('peix-jirano-');
const jira = await startFakeJira({ issues: { 'ACME-12': { summary: 'Fees', status: 'In Progress' } } });

writeFileSync(join(box, 'token'), 'the-token-of-last-year');
writeFileSync(join(box, 'config.json'), JSON.stringify({ jira: { site: jira.url, email: jira.email } }));

export const meta = {
  server: true,
  fixture: 'auto',
  env: { CONFIG_FILE: join(box, 'config.json'), JIRA_TOKEN_FILE: join(box, 'token') },
};

export default async function (ctx) {
  const { assert } = ctx;
  const seg = `document.querySelector('#sbRight .jira')`;

  const {
    chats: [chat],
  } = makeFixture(ctx.fixture.dir, [
    { cwd: process.cwd(), title: 'Fees work', prompt: 'Pick up ACME-12.', reply: 'ok' },
  ]);

  try {
    await ctx.waitFor(seg, { what: 'the word on the bar' });
    assert.equal(await ctx.evaluate(`${seg}.textContent`), '!Jira refused your token');
    assert.match(await ctx.evaluate(`${seg}.dataset.tip ?? ${seg}.title`), /must be authenticated.*Settings › Jira/);

    await ctx.evaluate(`${seg}.click()`);

    await ctx.waitFor(
      `document.querySelector('#settings').open && /must be authenticated/.test(document.querySelector('#jiraSet .sjst')?.textContent)`,
      { what: 'Settings › Jira, and why' },
    );

    await ctx.settle();
    await ctx.shot('1-refused');

    await ctx.evaluate(
      `(box => { box.value = ${JSON.stringify(jira.token)}; box.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#jiraSet .sjtok'))`,
    );

    await ctx.waitFor(`!${seg}`, { what: 'the word gone' });

    await ctx.waitFor(
      `document.querySelector('#slist > .card[data-id="${chat.id}"] .ctk')?.dataset.key === 'ACME-12' || /ACME-12/.test(document.querySelector('#slist > .card[data-id="${chat.id}"] .ctk')?.textContent)`,
      {
        what: 'the ticket on its card',
      },
    );
  } finally {
    await jira.close();
  }
}
