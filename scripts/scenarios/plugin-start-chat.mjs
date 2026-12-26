// A chat a plugin's page part starts with words to send (handle.startChat with `send`). What this checks: in a prompt with
// nothing in it they are sent; with words of yours there by the time its Claude is up, they go on a line after those,
// nothing is sent, and a note says so.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const box = realpathSync(tmpDir('peix-plchat-'));
const work = join(box, 'acme');
const folder = join(box, 'plugins', 'deploy');
const config = join(box, 'config.json');

mkdirSync(work);
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'deploy', api: 12, page: 'page.js' }));
writeFileSync(join(folder, 'page.js'), `window.deploy = window.peix.ext.register('deploy', {});\n`);
writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'One', prompt: 'hi', reply: 'Hi.' }]);

export const meta = { server: true, fake: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  await ctx.waitFor(`!!window.deploy`, { what: 'the plugin’s page part' });

  const start = prompt =>
    ctx.evaluate(`(() => {
      window.started = null;
      window.deploy.startChat({ cwd: ${JSON.stringify(work)}, prompt: ${JSON.stringify(prompt)}, send: true })
        .then(chat => (window.started = chat), error => (window.started = { error: error.message }));
    })()`);

  const said = async () => {
    await ctx.waitFor(`!!window.started`, { what: 'the chat started', timeout: 30_000 });
    const { sessionId } = await ctx.evaluate(`window.started`);

    await ctx.sleep(1500); // sent, it would be a prompt of the chat by now
    const { body } = await ctx.server.api(`api/sessions/${sessionId}/messages`);

    return (body.entries || []).filter(entry => entry.role === 'user').map(entry => entry.text);
  };

  await start('bring it back up');
  ctx.assert.deepEqual(await said(), ['bring it back up'], 'sent, with nothing else in the prompt');

  const first = await ctx.evaluate(`window.peix.state().termId`);

  await start('and down again');

  await ctx.waitFor(`window.peix.term(0).ws === 1 && window.peix.state().termId !== '${first}'`, {
    what: 'its drawer',
  });

  await ctx.waitFor(`window.peix.screen(0).some(row => /^❯/.test(row))`, { what: 'its prompt' });

  await ctx.evaluate(
    `document.querySelector('#termBody textarea').dispatchEvent(new InputEvent('input', { data: 'half a thought', inputType: 'insertText', bubbles: true }))`,
  );

  ctx.assert.deepEqual(await said(), [], 'nothing sent with words of yours there');

  ctx.assert.match(
    (await ctx.screen(0)).join('\n'),
    /half a thought⏎and down again/,
    'its words on a line after yours, the break as the fake draws one',
  );

  ctx.assert.match(await ctx.evaluate(`document.querySelector('.note')?.textContent || ''`), /not sent/);
}
