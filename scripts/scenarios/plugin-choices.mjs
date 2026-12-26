// A row of choices shared across places (API 9, 2026-12-22, plugin/choices.js), by two made-up plugins with a row of the
// same id: the one pressed in a place is the one the next place opens on, over a reload; one that is only a visit is
// never kept — not by a press, a key, a reload, another page of the board, nor by a row that does not say it is one —, and
// is over as the place is left; opened at one with something in hand it is a visit too, yours a press away, or Stay; what
// a place cannot do is dimmed and says why, its last one that it can is shown; All is a place's own; a dot moves nothing;
// ⌃ and a digit press them while the place is open, never a visit one; short of width the names shorten, in their order.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plchoice-'));
const config = join(box, 'config.json');

const plugin = (name, page) => {
  mkdirSync(join(box, 'plugins', name), { recursive: true });
  writeFileSync(join(box, 'plugins', name, 'plugin.json'), JSON.stringify({ name, api: 9, page: 'page.js' }));
  writeFileSync(join(box, 'plugins', name, 'page.js'), `(() => {\n${page}\n})();\n`);
};

const HEAD = `const OPTIONS = [
    { id: 'alpha', label: 'alpha' }, { id: 'bravo', label: 'bravo' }, { id: 'charlie', label: 'charlie' },
    { id: 'staging', label: 'staging', short: 'stg', apart: true },
    { id: 'live', label: 'live', visit: true, say: 'read-only' },
  ];
  const head = title => '<div class="ahead" style="display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;padding:12px 16px"><b>' + title + '</b><div class="arow"></div><span style="flex:1"></span><span class="aread">read 11:52</span><button type="button" class="btn">Read again</button></div>';`;

plugin(
  'stores',
  `${HEAD}
  let dots = { bravo: 'the ledger keeps crashing', live: 'close to its limit' };
  const stores = window.peix.ext.register('stores', { places: [{ id: 'home', title: 'Stores', icon: '', area: 'main',
    open: (el, handle, arg) => {
      el.innerHTML = head('Stores') + '<div class="aline"></div><p class="abody" style="padding:0 16px"></p>';
      const said = window.acmeSaid = [];
      const draw = id => { el.querySelector('.abody').textContent = 'rows of ' + id; };
      const row = window.acmeRow = handle.choices(el.querySelector('.arow'), { id: 'stage', label: 'Environment', options: OPTIONS,
        line: el.querySelector('.aline'), dot: id => dots[id], at: arg?.stage, from: arg?.from,
        onChange: (id, at) => { said.push([id, at.visit, at.was]); draw(id); } });
      draw(row.value);
    },
    again: arg => window.acmeRow.go(arg.stage, { visit: true, from: arg.from }) }] });
  window.acmeStores = { stores, dots: next => { dots = next; window.acmeRow.redraw(); } };`,
);

plugin(
  'calls',
  `${HEAD}
  const calls = window.peix.ext.register('calls', { places: [
    { id: 'home', title: 'Calls', icon: '<circle cx="8" cy="8" r="5"/>', area: 'main', open: (el, handle, arg) => {
      el.innerHTML = head('Calls');
      window.acmeCalls = handle.choices(el.querySelector('.arow'), { id: 'stage', label: 'Environment', options: OPTIONS, at: arg?.stage,
        off: id => ['staging', 'live'].includes(id) && 'Calls are for development only', onChange() {} });
    } },
    { id: 'news', title: 'News', icon: '<circle cx="8" cy="8" r="3"/>', area: 'main', open: (el, handle) => {
      el.innerHTML = head('News');
      window.acmeNews = handle.choices(el.querySelector('.arow'), { id: 'stage', label: 'Environment', options: OPTIONS, all: 'All', start: 'all', onChange() {} });
    } },
    { id: 'plain', title: 'Plain', icon: '<circle cx="8" cy="8" r="2"/>', area: 'main', open: (el, handle) => {
      el.innerHTML = head('Plain'); // one that forgot to say live is only a visit
      window.acmePlain = handle.choices(el.querySelector('.arow'), { id: 'stage', options: OPTIONS.map(({ id, label }) => ({ id, label })), onChange() {} });
    } },
  ] });
  window.acmeAsk = calls;`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: box, title: 'A chat', prompt: 'hi', reply: 'Hello.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};

  const go = (place, arg) =>
    ctx.evaluate(`window.acmeAsk.openPlace('${place}'${arg ? `, ${JSON.stringify(arg)}` : ''})`);

  const press = id => ctx.evaluate(`document.querySelector('#xmain [data-choice="${id}"]').click()`);

  const row = () =>
    ctx.evaluate(`(() => {
      const at = document.querySelector('#xmain .xch');
      return at && {
        on: at.querySelector('[aria-pressed="true"]')?.dataset.choice,
        line: (el => (el && !el.hidden ? el.textContent : ''))(document.querySelector('#xmain .xchl')),
        ring: document.querySelector('#xmain').classList.contains('xvisit'),
      };
    })()`);

  const kept = () => ctx.evaluate(`JSON.parse(localStorage.getItem('peixairada-choices') || '{}').stage || []`);

  await ctx.waitFor(`!!window.acmeAsk`, { what: 'the plugins' });

  // ---- a press is yours in every place
  await go('stores:home');
  ctx.assert.deepEqual(await row(), { on: 'alpha', line: '', ring: false }, 'its first option, nothing pressed yet');

  out.order = await ctx.evaluate(
    `[...document.querySelectorAll('#xmain .xcht')].map(tray => [...tray.querySelectorAll('button')].map(b => b.dataset.choice).join(' '))`,
  );

  ctx.assert.deepEqual(out.order, ['alpha bravo charlie', 'staging', 'live'], 'apart where it says so');
  await press('bravo');
  ctx.assert.deepEqual(await ctx.evaluate(`window.acmeSaid`), [['bravo', false, 'alpha']]);
  await go('home');
  ctx.assert.equal((await row()).on, 'bravo', "another plugin's place opens on it");
  await ctx.reload();
  await ctx.waitFor(`!!window.acmeAsk`, { what: 'the plugins again' });
  await go('stores:home');
  ctx.assert.equal((await row()).on, 'bravo', 'and after a reload');

  // ---- what needs you there: said, moving nothing
  const lefts = () =>
    ctx.evaluate(`[...document.querySelectorAll('#xmain .xchb')].map(b => Math.round(b.getBoundingClientRect().left))`);

  out.dot = await ctx.evaluate(
    `(b => [!b.querySelector('.xchd').hidden, b.title, b.getAttribute('aria-label')])(document.querySelector('#xmain [data-choice="bravo"]'))`,
  );

  ctx.assert.deepEqual(out.dot, [true, 'bravo — the ledger keeps crashing · ⌃2', 'bravo: the ledger keeps crashing']);

  const before = await lefts();

  await ctx.settle();
  await ctx.shot('row');
  await ctx.evaluate(`window.acmeStores.dots({ alpha: 'one', charlie: 'two' })`);
  ctx.assert.deepEqual(await lefts(), before, 'a dot come or gone moves no button');
  ctx.assert.equal((await row()).on, 'bravo');

  // ---- one that is only a visit
  await press('live');

  ctx.assert.deepEqual(await row(), {
    on: 'live',
    line: 'Live, read-only. A visit: it ends when you leave Stores.Back to bravo',
    ring: true,
  });

  ctx.assert.deepEqual(await kept(), ['bravo'], 'never kept');
  await ctx.settle();
  await ctx.shot('visit');
  await ctx.evaluate(`document.querySelector('#xmain [data-chback]').click()`);
  ctx.assert.deepEqual(await row(), { on: 'bravo', line: '', ring: false }, 'back');

  // over as the place is left, by another place, by a reload, for another page of the board
  await press('live');
  await go('news');
  await go('stores:home');
  ctx.assert.deepEqual(await row(), { on: 'bravo', line: '', ring: false });
  await press('live');

  const other = await ctx.evaluate(`(() => {
    // another page of this board, as its own window on the same storage
    return JSON.parse(localStorage.getItem('peixairada-choices')).stage;
  })()`);

  ctx.assert.deepEqual(other, ['bravo'], 'nothing for another page to open on');
  await ctx.reload();
  await ctx.waitFor(`!!window.acmeAsk`, { what: 'the plugins again' });
  await go('stores:home');
  ctx.assert.equal((await row()).on, 'bravo');

  // a row that does not say so cannot keep it either, and what an older one kept is dropped
  await go('plain');
  await press('live');
  ctx.assert.equal((await row()).on, 'live', 'its press shows it');
  ctx.assert.deepEqual(await kept(), ['bravo'], 'and keeps nothing');
  await ctx.evaluate(`localStorage.setItem('peixairada-choices', JSON.stringify({ stage: ['live', 'charlie'] }))`);
  await go('stores:home');
  ctx.assert.equal((await row()).on, 'charlie');
  ctx.assert.deepEqual(await kept(), ['charlie']);

  // another page pressed one: this one stays where it is, and the next place opens on it
  await ctx.evaluate(`localStorage.setItem('peixairada-choices', JSON.stringify({ stage: ['alpha', 'charlie'] }))`);
  ctx.assert.equal((await row()).on, 'charlie');
  await go('home');
  ctx.assert.equal((await row()).on, 'alpha');

  // ---- opened at one, with something in hand
  await go('stores:home', { stage: 'charlie', from: 'an alert' });

  ctx.assert.deepEqual(await row(), {
    on: 'charlie',
    line: 'Opened from an alert on charlie. Your environment is still alpha.Back to alphaStay on charlie',
    ring: false,
  });

  ctx.assert.equal((await kept())[0], 'alpha', 'yours stays');
  await ctx.settle();
  await ctx.shot('opened-at');
  await go('stores:home', { stage: 'bravo' }); // open already: its `again`
  ctx.assert.match((await row()).line, /^A visit to bravo\. Your environment is still alpha\.Back to alpha/);

  // the line it was given stays where the place has it, in a place laid out as a column too
  out.column = await ctx.evaluate(`(() => {
    const el = document.querySelector('#xmain');
    const was = el.style.cssText;

    el.style.display = 'flex';
    el.style.flexDirection = 'column';
    const [head, line, body] = ['.ahead', '.aline', '.abody'].map(one => el.querySelector(one).getBoundingClientRect());

    el.style.cssText = was;
    return { under: line.top >= head.bottom - 1, over: line.bottom <= body.top + 1, high: line.height, wide: line.width >= head.width - 1 };
  })()`);

  ctx.assert.deepEqual({ ...out.column, high: 0 }, { under: true, over: true, high: 0, wide: true });
  ctx.assert.ok(out.column.high < 60, `a line, ${out.column.high} px high`);
  await ctx.evaluate(`document.querySelector('#xmain [data-chstay]').click()`);
  ctx.assert.deepEqual(await row(), { on: 'bravo', line: '', ring: false });
  ctx.assert.equal((await kept())[0], 'bravo', 'Stay makes it yours');
  ctx.assert.deepEqual(await ctx.evaluate(`window.acmeSaid.at(-1)`), ['bravo', false, 'bravo']);
  await go('home');
  await go('stores:home', { stage: 'bravo' });
  ctx.assert.equal((await row()).line, '', 'yours, opened by a link, is no visit');

  // ---- what a place cannot do
  await press('staging');
  await go('home');

  ctx.assert.deepEqual(await row(), {
    on: 'bravo',
    line: 'Calls are for development only, so this is bravo. Your environment is still staging.',
    ring: false,
  });

  await press('staging');
  ctx.assert.equal((await row()).on, 'bravo', 'a dimmed one goes nowhere');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.note')?.textContent`),
    'Calls are for development only',
  );

  await ctx.settle();
  await ctx.shot('cannot');
  await go('stores:home');
  ctx.assert.equal((await row()).on, 'staging', 'yours still');

  // ---- All, a place's own
  await go('news');
  ctx.assert.equal((await row()).on, 'all');
  await press('live');
  ctx.assert.match((await row()).line, /Back to All$/);
  await ctx.evaluate(`document.querySelector('#xmain [data-chback]').click()`);
  ctx.assert.equal((await row()).on, 'all');
  await press('charlie');
  await go('stores:home');
  ctx.assert.equal((await row()).on, 'charlie', 'a press there is yours, All is not');

  // ---- its keys
  const ctrl = (code, type = 'keyDown') =>
    ctx.send('Input.dispatchKeyEvent', {
      type: type === 'keyDown' ? 'rawKeyDown' : type,
      code,
      key: code === 'ControlLeft' ? 'Control' : code.slice(-1),
      windowsVirtualKeyCode: code === 'ControlLeft' ? 17 : code.charCodeAt(5),
      modifiers: 2,
    });

  await ctrl('ControlLeft');

  out.keys = await ctx.evaluate(
    `[...document.querySelectorAll('#xmain .xch.xchkeys .xchk')].filter(el => getComputedStyle(el).visibility === 'visible').map(el => el.textContent)`,
  );

  ctx.assert.deepEqual(out.keys, ['1', '2', '3', '4'], 'said while ⌃ is held, none for the visit');
  ctx.assert.deepEqual(await lefts(), before, 'moving nothing');
  await ctx.settle();
  await ctx.shot('keys');
  await ctrl('Digit4');
  ctx.assert.equal((await row()).on, 'staging');
  await ctrl('Digit5');
  ctx.assert.equal((await row()).on, 'staging', 'none for the visit one');
  await ctrl('Digit2');
  await ctrl('ControlLeft', 'keyUp');
  ctx.assert.equal((await row()).on, 'bravo');
  await ctx.evaluate(`window.acmeAsk.openPlace('stores:home'); window.acmeStores.stores.closePlace()`);
  ctx.assert.equal(await ctx.evaluate(`window.peixKey('Digit1', 'ctrlonly')`), false, 'no key with the place shut');
  ctx.assert.equal((await kept())[0], 'bravo');

  // ---- short of width: one line, in the same order, nothing out of reach
  await go('stores:home');

  for (const [width, fit] of [
    [1280, '0'],
    [640, '0'],
    [420, '1'],
    [340, '2'],
  ]) {
    await ctx.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await ctx.waitFor(`innerWidth === ${width}`, { what: `${width} px` });
    await ctx.settle();

    const now = await ctx.evaluate(`(() => {
      const at = document.querySelector('#xmain .xch');
      const tops = [...at.querySelectorAll('.xchb')].map(b => Math.round(b.getBoundingClientRect().top));
      return { fit: at.dataset.fit, order: [...at.querySelectorAll('.xchb')].map(b => b.dataset.choice), line: new Set(tops).size, over: at.scrollWidth - at.clientWidth, own: at.parentElement.classList.contains('xchown'), room: document.querySelector('#xmain').clientWidth, words: [...at.querySelectorAll('.xchb')].map(b => b.innerText.trim()) };
    })()`);

    out[`at${width}`] = now;
    ctx.log(JSON.stringify(now));
    ctx.assert.deepEqual(now.order, ['alpha', 'bravo', 'charlie', 'staging', 'live']);
    ctx.assert.equal(now.line, 1);
    ctx.assert.ok(now.over <= 1, `all in sight at ${width}: ${JSON.stringify(now)}`);
    if (fit !== null) ctx.assert.equal(now.fit, fit, `${width}: ${JSON.stringify(now)}`);
    await ctx.shot(`at-${width}`);
  }

  // ---- in the app: told how many of the keys there are, for one pressed on a page in the place
  await ctx.send('Emulation.clearDeviceMetricsOverride');

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.evaluate(`window.acmeAsk.closePlace(); window.acmeStores.stores.closePlace()`); // open, a reload opens it again
  await ctx.reload();
  await ctx.waitFor(`!!window.acmeAsk`, { what: 'the plugins in the app' });

  const told = () => ctx.evaluate(`window.__posts.filter(m => m.type === 'choices').map(m => m.count)`);

  ctx.assert.deepEqual(await told(), []);
  await go('stores:home');
  ctx.assert.deepEqual(await told(), [4], 'four: a visit has none');
  await go('home');
  await ctx.evaluate(`window.acmeAsk.closePlace()`);
  ctx.assert.deepEqual(await told(), [4, 0], 'from a row to a row is no news; the place shut is');
  return out;
}
