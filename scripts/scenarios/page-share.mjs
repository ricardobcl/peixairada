// A page beside a chat its Claude may look at by itself (chat/page-share.js), the app stood in for: shared from its tab's
// menu, Claude is told of a command in the sheet, typed unsent; dropped there, nothing is shared. The command, run as
// Claude would, prints the page as it is, and the eye on the tab is filled while it looks. A click on the eye ends it,
// and so does its tab closed. A plugin's page has it too, and never one you are in as yourself.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

const box = realpathSync(tmpDir('peix-pgsh-'));
const dir = join(box, 'runner');

mkdirSync(dir);
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'runner', api: 12, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `window.__runner = window.peix.ext.register('runner', {
    tabs: [{ kind: 'app', title: 'The app', icon: '<circle cx="8" cy="8" r="5"/>', mount: el => { el.innerHTML = '<div class="web" style="height:100%"></div>'; return {}; } }],
  });`,
);

writeFileSync(join(box, 'config.json'), JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [dir] }));

export const meta = {
  ...{ server: true, fake: true, fixture: 'auto', size: [1500, 940] },
  env: { CONFIG_FILE: join(box, 'config.json') },
};

const run = command =>
  new Promise(res => {
    execFile('/bin/sh', ['-c', command], (error, stdout, stderr) => res({ code: error?.code || 0, stdout, stderr }));
  });

export default async function (ctx) {
  const { assert } = ctx;
  const [chat] = ctx.fixture.chats;
  const url = 'http://localhost:4000/orders?token=hunter2hunter2';

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.PEIX_CAN = ['surface', 'look'];
      window.webkit = { messageHandlers: { hub: { postMessage: m => {
        if (m.type === 'pageCookies') setTimeout(() => window.peixPageReady(m.seq, null));
        if (m.type === 'pageLook') setTimeout(() => { const c = Object.assign(document.createElement('canvas'), { width: 40, height: 30 });
          window.peixPageLook(m.seq, null, { png: c.toDataURL('image/png').split(',')[1], width: 40, height: 30, title: 'Orders', errors: '[{"at":1,"text":"TypeError: no total"}]' }); }, 300);
      } } } };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);

  await ctx.evaluate(
    `(() => { const a = Object.assign(document.createElement('a'), { href: ${JSON.stringify(url)}, textContent: 'x' }); document.querySelector('#log').append(a); a.click(); a.remove(); })()`,
  );

  await ctx.waitFor(`!!document.querySelector('.ptab.on.pane')`, { what: 'the page on a tab' });

  const row = async words => {
    await ctx.evaluate(`(() => { const tab = document.querySelector('.ptab.pane'), box = tab.getBoundingClientRect();
      tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 8, clientY: box.top + 8 })); })()`);

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(one => one.textContent.trim().startsWith(${JSON.stringify(words)})).click()`,
    );
  };

  const eye = () => ctx.evaluate(`document.querySelector('.pshare .vh')?.textContent || ''`);
  const shut = () => ctx.waitFor(`!document.querySelector('#give').open`, { what: 'the sheet gone', timeout: 20_000 });
  const leaves = () => (existsSync(join(ctx.server.dir, 'shares')) ? readdirSync(join(ctx.server.dir, 'shares')) : []);

  const sheet = async () => {
    await ctx.waitFor(`document.querySelector('#give').open`, { what: 'the sheet' });
    return ctx.evaluate(`document.querySelector('#giveText').value`);
  };

  // ---- dropped at the sheet: not shared
  await row('Let Claude look');
  await sheet();
  assert.equal(leaves().length, 1);
  await ctx.evaluate(`document.querySelector('#give').close()`);
  await ctx.waitFor(`!document.querySelector('.pshare')`, { what: 'no eye' });
  await ctx.waitFor(`true`);

  // ---- told: the eye, and the command as Claude runs it
  await row('Let Claude look');
  const words = await sheet();
  const command = /\n(\S.*page-look\.mjs .*)\n/.exec(words)[1];

  assert.match(words, /until \d\d:\d\d or until I stop it/);
  await ctx.shot('sheet');
  await ctx.evaluate(`document.querySelector('#giveGo').click()`);
  await shut();
  assert.match(await eye(), /^Claude can look at this page until \d\d:\d\d$/);
  await ctx.settle();
  await ctx.shot('shared');
  const look = run(command);

  await ctx.waitFor(`!!document.querySelector('.pshare.looking')`, { what: 'the eye while it looks' });
  assert.equal(await eye(), 'Claude is looking at this page');
  await ctx.shot('looking');
  const { stdout, stderr } = await look;

  assert.match(stdout, /^The page: http:\/\/localhost:4000\/orders\?token=… \(Orders\)\n/, stderr);
  assert.ok(existsSync(/to read: (.*)$/m.exec(stdout)[1]));
  assert.match(stdout, /TypeError: no total/);
  await ctx.waitFor(`!document.querySelector('.pshare.looking')`, { what: 'the eye at rest' });

  // ---- ended by a click on the eye, which opens nothing
  await ctx.evaluate(`document.querySelector('.pshare').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  await ctx.waitFor(`!document.querySelector('.pshare')`, { what: 'no eye' });
  assert.match((await run(command)).stderr, /No look at the page|not shared with you/);

  // ---- …and with its tab
  await row('Let Claude look');
  await sheet();
  await ctx.evaluate(`document.querySelector('#giveGo').click()`);
  await shut();
  assert.equal(leaves().length, 1);
  await ctx.evaluate(`document.querySelector('.ptab.pane .x').click()`);
  for (let turn = 0; turn < 50 && leaves().length; turn++) await new Promise(done => setTimeout(done, 100));
  assert.deepEqual(leaves(), [], 'its leave gone with its tab');

  // ---- a plugin's page
  const id = JSON.stringify(chat.id);

  const pageOf = looks =>
    ctx.evaluate(`(async () => { window.__heard = []; await window.__runner.openTab(${id}, 'app');
      window.__page = await window.__runner.pageIn(document.querySelector('.xtab .web'), 'https://app.acme.dev/', { looks: ${JSON.stringify(looks)} }); })()`);

  await pageOf('yours');

  assert.match(
    await ctx.evaluate(`window.__page.share(${id}).catch(error => error.message)`),
    /^share: you are in this page as yourself/,
  );

  await pageOf(true);
  await ctx.evaluate(`void window.__page.share(${id}, { title: 'The app', onShare: how => window.__heard.push(how) })`);
  await sheet();
  await ctx.evaluate(`document.querySelector('#giveGo').click()`);
  await shut();
  assert.equal(await ctx.evaluate(`window.__page.shared()`), 'shared');

  assert.match(
    await ctx.evaluate(`document.querySelector('.ptab[data-tab="x:runner:app"] .vh').textContent`),
    /can look/,
  );

  await ctx.evaluate(`window.__page.close()`);
  await ctx.waitFor(`window.__heard.join() === 'shared,'`, { what: 'over with its page' });
  return { ok: true };
}
