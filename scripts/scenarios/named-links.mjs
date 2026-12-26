// A commit and a ticket Claude names are links (chat/named.js), once known. What this checks: a hash git has in the chat's
// folder is one, short, whole, in code and in a block; one it has not, a part of a word or of a branch's name, a number
// and an id are text; a ticket Jira answered for is one and its look-alike is not; over the terminal the reply's rows
// have the same, and a tool's row its own; a press opens the commit in the changes tab and, in the app, the ticket on a
// tab of the chat, though its site is not one the board keeps; the words stay as they were written.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startFakeJira } from '../fakes/fakejira.mjs';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = realpathSync(tmpDir('peix-named-'));
const cwd = join(dir, 'shop');
const screen = join(dir, 'screen.json');
const config = join(dir, 'config.json');

const git = (...args) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=Mara Lind', '-c', 'user.email=m@t', ...args], { stdio: 'pipe' })
    .toString()
    .trim();

mkdirSync(cwd);
git('init', '-q', '-b', 'main');

const commit = (file, subject) => {
  writeFileSync(join(cwd, file), `${subject}\n`);
  git('add', '.');
  git('commit', '-q', '-m', subject);
  return git('rev-parse', 'HEAD');
};

const one = commit('cart.md', 'Round the cart');
const two = commit('tax.md', 'Add the tax');
const [short, code, block] = [one.slice(0, 7), two.slice(0, 9), two.slice(0, 8)];

const jira = await startFakeJira({
  projects: ['SHOP'],
  issues: { 'SHOP-12': { summary: 'Tax in the cart', status: 'In Progress', cat: 'indeterminate' } },
});

writeFileSync(config, JSON.stringify({ jira: { site: jira.url, email: jira.email } }));

const words = `Done in ${short} and \`${code}\`, whole ${one}, for SHOP-12.`;
const others = `Not deadbee, 1234567, feat/SHOP-12-tax, x${short} or UTF-8.`;
const reply = `${words}\n\n${others}\n\n\`\`\`\n${block} Add the tax\n\`\`\``;

writeFileSync(
  screen,
  JSON.stringify({
    screen: [
      '⏺ Bash(git log)',
      `  ⎿  ${block} Add the tax`,
      '',
      `⏺ Done in ${short} and ${code}, whole`,
      `  ${one}, for SHOP-12.`,
      '',
      `  ${others}`,
      '',
    ],
  }),
);

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: { FAKE_SCREEN: screen, FAKE_TUI: 'fullscreen', JIRA_API_TOKEN: jira.token, CONFIG_FILE: config },
};

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Tax', prompt: 'do SHOP-12', reply, at: new Date(Date.now() - 60_000) },
  ]);

  const [{ id }] = chats;

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();

  await ctx.waitFor(`window.peix.session('${id}')?.tickets?.length === 1`, {
    what: 'its ticket, from Jira',
    timeout: 15_000,
  });

  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelectorAll('#log .msg.assistant a.named').length === 5`, { what: 'its links' });
  await ctx.settle();
  await ctx.shot('words');

  out.links = await ctx.evaluate(
    `[...document.querySelectorAll('#log .msg.assistant a.named')].map(el => [el.textContent, el.getAttribute('href'), (el.closest('pre') || el.parentElement).localName])`,
  );

  assert.deepEqual(out.links, [
    [short, `commit:${one}`, 'p'],
    [code, `commit:${two}`, 'code'],
    [one, `commit:${one}`, 'p'],
    ['SHOP-12', `${jira.url}/browse/SHOP-12`, 'p'],
    [block, `commit:${two}`, 'pre'],
  ]);

  const said = await ctx.evaluate(`document.querySelector('#log .msg.assistant .text').textContent`);

  assert.ok(said.includes(words.replaceAll('`', '')) && said.includes(others), 'the words as they were');

  // ⌘-click: behind, and you stay; a click: in sight
  const press = (nth, init = '{}') =>
    ctx.evaluate(
      `[...document.querySelectorAll('#log .msg.assistant a.named')][${nth}].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...${init} }))`,
    );

  const ticketTab = `document.querySelector('.ptab[data-tab$="/browse/SHOP-12"]')`;

  const posted = () =>
    ctx.evaluate(`window.__posts.splice(0).filter(post => post.type === 'external').map(post => post.url)`);

  await posted();
  await press(1, '{ metaKey: true }');
  await ctx.waitFor(`document.querySelector('.ptab[data-tab="changes"]')`, { what: 'the changes tab, behind' });
  assert.equal(await ctx.evaluate(`document.querySelector('#chg').checkVisibility()`), false, 'not in sight');
  await press(0);

  await ctx.waitFor(`document.querySelector('#chg .tbt')?.textContent.trim() === '${one.slice(0, 7)}'`, {
    what: 'the commit in the changes tab',
  });

  // the tab in sight, ⌘ leaves it as it is, and says so
  await press(1, '{ metaKey: true }');
  await ctx.waitFor(`/changes tab is in use/.test(document.querySelector('.note')?.textContent)`, { what: 'why not' });
  await ctx.sleep(300);

  assert.equal(
    await ctx.evaluate(`document.querySelector('#chg .tbt')?.textContent.trim()`),
    one.slice(0, 7),
    'the commit it was on',
  );

  await press(3, '{ altKey: true }');
  assert.deepEqual(await posted(), [`${jira.url}/browse/SHOP-12`], '⌥: the browser');
  assert.equal(await ctx.evaluate(`!!${ticketTab}`), false);
  await press(3);

  await ctx.waitFor(
    `window.peix.state().tabs?.some?.(key => key.endsWith('/browse/SHOP-12')) || document.querySelector('.ptab[data-tab$="/browse/SHOP-12"]')`,
    {
      what: 'the ticket on a tab of the chat',
    },
  );

  assert.deepEqual(
    await ctx.evaluate(`window.__posts.filter(post => post.type === 'external')`),
    [],
    'and not in the browser',
  );

  // over the terminal
  await ctx.key('KeyC');

  await ctx.waitFor(`(window.peix.screen(0) || []).some(row => row.includes('for SHOP-12'))`, {
    what: 'the reply on the screen',
  });

  await ctx.waitPrompt(30_000, 0);
  await ctx.settle();

  const linksAt = text =>
    ctx.evaluate(`(async () => {
      const buffer = window.peix.xt(0).buffer.active;
      for (let at = 0; at < buffer.length; at++) {
        if (buffer.getLine(at).translateToString(true).includes(${JSON.stringify(text)})) return (await window.peix.links(at + 1, 0)).map(link => [link.text, link.href]);
      }
      return null;
    })()`);

  assert.deepEqual(await linksAt('Done in'), [
    [short, `commit:${one}`],
    [code, `commit:${two}`],
  ]);

  assert.deepEqual(await linksAt('for SHOP-12'), [
    [one, `commit:${one}`],
    ['SHOP-12', `${jira.url}/browse/SHOP-12`],
  ]);

  assert.deepEqual(await linksAt('Not deadbee'), []);
  assert.deepEqual(await linksAt('⎿'), [[block, `commit:${two}`]], 'a tool’s row, by its own words');
  await jira.close();
  return out;
}
