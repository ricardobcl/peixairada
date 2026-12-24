// A page beside a chat given to its Claude (chat/page-give.js; a plugin's page.give, API 12), the app stood in for (the
// real one is shell-checks/page-look.mjs'): a page of this Mac's has the button and the row, a page on the web neither;
// what the sheet holds is the picture, the address with nothing that signs anyone in, and the page's last errors, the
// same one counted; a press on it types all of that, unsent. One thing pointed at in the page is told by what it is, with
// a cut of the picture around it; pressed again it is left. A plugin's page is given only when it was opened as one
// that may be, and one you are in as yourself says so; a refusal of the app's is said in its words.
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

const box = realpathSync(tmpDir('peix-pggv-'));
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

const ERRORS = [
  { at: 1, kind: 'console', text: 'an old one' },
  ...Array.from({ length: 3 }, () => ({ at: 2, kind: 'error', text: 'TypeError: total is not a function' })),
  {
    at: 3,
    kind: 'promise',
    text: 'GET http://localhost:4000/me?token=hunter2hunter2&page=2 failed\n  Authorization: Bearer abc.def',
  },
  { at: 4, kind: 'console', text: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln is no session=abcd' },
];

export default async function (ctx) {
  const { assert } = ctx;
  const [chat] = ctx.fixture.chats;
  const id = JSON.stringify(chat.id);
  const at = 'http://localhost:4000/orders/3f2b8f0a-1111-4222-8333-444455556666?step=2&code=9f8e7d6c&q=two+words#/pay';

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.PEIX_CAN = ['surface', 'look'];
      window.__draw = (width, height) => { const c = Object.assign(document.createElement('canvas'), { width, height }), x = c.getContext('2d');
        x.fillStyle = '#f7f7fa'; x.fillRect(0, 0, width, height); x.fillStyle = '#2a4cff'; x.fillRect(60, 60, width - 120, 90);
        x.fillStyle = '#c9cbd6'; for (let i = 0; i < 6; i++) x.fillRect(60, 210 + i * 70, width - 120 - i * 60, 34); return c.toDataURL('image/png').split(',')[1]; };
      window.webkit = { messageHandlers: { hub: { postMessage: m => { window.__posts.push(m);
        if (m.type === 'pageCookies') setTimeout(() => window.peixPageReady(m.seq, null));
        if (m.type === 'pagePoint') window.__point = m.on ? m.seq : (setTimeout(seq => window.peixPageLook(seq, null, null), 0, window.__point), null);
        if (m.type === 'pageLook') setTimeout(() => window.__refuse ? window.peixPageLook(m.seq, window.__refuse, null)
          : window.peixPageLook(m.seq, null, { png: window.__draw(1000, 1200), width: 1000, height: 1200, title: 'Orders', errors: ${JSON.stringify(JSON.stringify(ERRORS))} }));
      } } } };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);

  // a link in the chat's words, pressed
  const open = url =>
    ctx.evaluate(
      `(() => { const a = Object.assign(document.createElement('a'), { href: ${JSON.stringify(url)}, textContent: 'x' }); document.querySelector('#log').append(a); a.click(); a.remove(); })()`,
    );

  const button = () => ctx.evaluate(`!!document.querySelector('.ptab.on .nav[data-nav="give"]')`);
  const press = selector => ctx.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);

  const sheet = async () => {
    await ctx.waitFor(`document.querySelector('#give').open`, { what: 'the sheet' });

    return ctx.evaluate(`({ title: document.querySelector('#giveT small').textContent, text: document.querySelector('#giveText').value,
      say: document.querySelector('#giveSay').textContent, pictures: [...document.querySelectorAll('#givePics img')].map(one => one.src.slice(0, 22)) })`);
  };

  // ---- a page of this Mac's: the button, and all of it seen first
  await open(at);
  await ctx.waitFor(`!!document.querySelector('.ptab.on.pane')`, { what: 'the page on a tab' });
  assert.equal(await button(), true);
  await press('.ptab.on .nav[data-nav="give"]');
  const first = await sheet();
  const lines = first.text.split('\n');

  assert.equal(first.title, 'Orders');

  assert.equal(
    lines[0],
    'The page beside this chat: http://localhost:4000/orders/3f2b8f0a-1111-4222-8333-444455556666?step=2&code=…&q=two%20words#/pay (Orders)',
  );

  assert.match(lines[1], /in the page's own words:$/);
  assert.match(lines[3], /TypeError: total is not a function \(3 times\)$/);
  assert.match(lines[4], /GET http:\/\/localhost:4000\/me\?token=…&page=2 failed Authorization: …/);
  assert.match(lines[5], /… is no session=…$/);
  assert.doesNotMatch(first.text, /hunter2|9f8e7d6c|eyJ|abc\.def/);
  assert.deepEqual(first.pictures, ['data:image/png;base64,']);
  const file = /^@(.*page-.*\.png)$/m.exec(first.text)[1].replace(/\\ /g, ' ');

  assert.ok(existsSync(file), 'the picture kept');
  await ctx.settle();
  await ctx.shot('sheet');
  await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);
  await ctx.shot('sheet-dark');
  await ctx.evaluate(`document.documentElement.dataset.theme = 'light'`);

  // ---- typed at the press, never sent
  await press('#giveGo');
  await ctx.waitFor(`!document.querySelector('#give').open`, { what: 'typed', timeout: 20_000 });

  await ctx.waitFor(`/The page beside this chat/.test(window.peix.screen(0) + (window.peix.screen(1) || ''))`, {
    what: 'the words on its prompt',
  });

  // ---- the same from the tab's menu; the app's refusal in its words
  await open(at);
  await ctx.waitFor(`!!document.querySelector('.ptab.on.pane')`, { what: 'its tab again' });
  await ctx.evaluate(`window.__refuse = 'the page went to another site'`);
  await press('.ptab.on .nav[data-nav="give"]');
  await ctx.waitFor(`/Not given: the page went to another site/.test(document.body.textContent)`, { what: 'why not' });
  await ctx.evaluate(`window.__refuse = null`);

  const rows =
    await ctx.evaluate(`(() => { const tab = document.querySelector('.ptab.on.pane'), box = tab.getBoundingClientRect();
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + 8, clientY: box.top + 8 }));
    return [...document.querySelectorAll('#ctxm button')].map(row => row.textContent.trim()); })()`);

  assert.deepEqual(rows.slice(0, 2), ['Give to Claude', 'Click a thing in it…']);
  await ctx.shot('menu');
  await ctx.evaluate(`document.querySelector('#ctxm button').click()`);
  await sheet();
  await ctx.evaluate(`document.querySelector('#give').close()`);

  // ---- one thing in it: waited for, left by a second press, then clicked
  const point = '.ptab.on .nav[data-nav="point"]';
  const waits = on => ctx.waitFor(`document.querySelector('${point}').getAttribute('aria-pressed') === '${on}'`);

  await press(point);
  await waits(true);
  await ctx.shot('pointing');
  await press(point);
  await waits(false);
  assert.equal(await ctx.evaluate(`document.querySelector('#give').open`), false);
  await press(point);
  await waits(true);

  await ctx.evaluate(
    `window.peixPageLook(window.__point, null, ${JSON.stringify(
      JSON.stringify({
        ...{
          test: 'send-button',
          role: 'button',
          words: 'Send',
          tag: 'button',
          id: '',
          home: 'transfer',
          about: 'form',
        },
        ...{ heading: 'Transfer', left: 900, top: 20, width: 80, height: 40, wide: 1000, high: 1200 },
      }),
    )})`,
  );

  const thing = await sheet();

  assert.match(
    thing.text,
    /: the button “Send” \(test id send-button, <button>\), in the form “Transfer”, inside test id transfer, at 900, 20, 80 × 40 px\.\n@/,
  );

  assert.deepEqual(await ctx.evaluate(`window.__posts.findLast(m => m.type === 'pageLook').cut`), {
    ...{ left: 740, top: 0, width: 260, height: 130 },
  });

  await ctx.shot('thing');
  await ctx.evaluate(`document.querySelector('#give').close()`);

  // ---- a page on the web: neither
  await open('https://github.com/acme/widgets/pull/12');

  await ctx.waitFor(`/github/.test(document.querySelector('.ptab.on.pane')?.dataset.tab)`, {
    what: 'a page of the web',
  });

  assert.equal(await button(), false);

  // ---- a plugin's own page
  const pageOf = looks =>
    ctx.evaluate(`(async () => {
      await window.__runner.openTab(${id}, 'app');
      const page = await window.__runner.pageIn(document.querySelector('.xtab .web'), 'https://app.acme.dev/home', { looks: ${JSON.stringify(looks)} });
      window.__page = page;
      const asked = window.__posts.findLast(m => m.type === 'pageCookies');
      return { looks: page.looks, asked: !!asked.looks };
    })()`);

  assert.deepEqual(await pageOf(false), { looks: false, asked: false });

  assert.match(
    await ctx.evaluate(`window.__page.give(${id}).catch(error => error.message)`),
    /^give: no picture of this page is given/,
  );

  assert.deepEqual(await pageOf('yours'), { looks: true, asked: true });
  const picture = await ctx.evaluate(`window.__page.picture()`);

  assert.ok(existsSync(picture.path) && picture.width === 1000);

  await ctx.evaluate(
    `void window.__page.give(${id}, { title: 'The app, as you' }).then(value => (window.__gave = value))`,
  );

  const yours = await sheet();

  assert.equal(yours.title, 'The app, as you');
  assert.match(yours.say, /in this page as yourself/);
  await ctx.evaluate(`document.querySelector('#give').close()`);
  await ctx.waitFor(`window.__gave === false`, { what: 'dropped' });
  return { ok: true };
}
