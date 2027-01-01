// The drawers drawn on the GPU (2026-12-12; Settings › Terminal › Draw on the GPU, term-gpu.js), on a software one here.
// What this keeps honest: on at first (2026-12-13), and on once on a board saved with it off before, the switch yours
// after; the switch takes the drawers open and the ones opened after, each refitted to its new cells and drawing what
// its screen holds; a context lost and given back draws again, with the half that shares its glyphs; one lost for good
// leaves its drawer drawn as text, whole and fitted, and the others be, until an attach from 30 s on tries the GPU again,
// twice at most; every loss is a line in the server's log; no more than eight are on it, whatever the tiles; the choice
// outlives a reload; and a browser with no WebGL 2 keeps the text and says so.
// The harness names the renderer (scenario.mjs); undefined here is no name at all, so the page's own default stands.
export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  gl: true,
  chrome: 'WebGL, which a headless Firefox has none of',
  prefs: { termGpu: undefined, gpuOn: undefined },
};

const GL = half => `document.querySelector('#termBody${half ? 'B' : ''} .xterm-screen canvas:not(.xterm-link-layer)')`;

export default async function (ctx) {
  const [other, chat] = ctx.fixture.chats;
  const gpus = () => ctx.peix('gpus()');
  const flip = () => ctx.evaluate(`document.querySelector('#termGpu').click()`);
  const say = () => ctx.evaluate(`document.querySelector('#termGpuSay').textContent`);

  /** A half fitted to its body, its text in the page or not, and how many pixels its canvas draws that are not ground. */
  const look = async (half, what) => {
    const term = await ctx.fitted(half);

    ctx.assert.deepEqual(
      [term.cols, term.rows],
      [term.propose.cols, term.propose.rows],
      `${what}: the grid is the one that fits`,
    );

    ctx.assert.ok(term.screen.w <= term.body.w + 0.5, `${what}: ${term.screen.w} px fits ${term.body.w}`);

    // read in the draw's own task: a WebGL canvas holds its frame no longer
    const ink = await ctx.evaluate(`new Promise(done => {
      const gl = ${GL(half)}, xt = window.peix.xt(${half});
      if (!gl) return done(0);
      const heard = xt.onRender(() => {
        heard.dispose();
        const copy = new OffscreenCanvas(gl.width, gl.height).getContext('2d');
        copy.drawImage(gl, 0, 0);
        const { data } = copy.getImageData(0, 0, gl.width, gl.height);
        let count = 0;
        for (let at = 4; at < data.length; at += 4) if (Math.abs(data[at] - data[0]) + Math.abs(data[at + 1] - data[1]) > 60) count++;
        done(count);
      });
      xt.refresh(0, xt.rows - 1);
    })`);

    const rows = await ctx.evaluate(
      `document.querySelectorAll('#termBody${half ? 'B' : ''} .xterm-rows > div').length`,
    );

    return { cols: term.cols, ink, rows, text: (await ctx.screen(half)).join('\n') };
  };

  await ctx.openChat(chat.id);
  await ctx.key('KeyC'); // ⌥⌘C: the claude here
  await ctx.waitPrompt();
  ctx.assert.deepEqual(await gpus(), [true, false], 'on at first');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#termGpu').checked`), true, 'and the switch says so');

  ctx.assert.match(
    await say(),
    /^Lighter .*Turn it off if a drawer tears, or if your font’s icons are blank$/,
    'and why one would turn it off',
  );

  // off: as text
  await flip();
  ctx.assert.equal((await ctx.peix('prefs()')).termGpu, false, 'kept');
  ctx.assert.deepEqual(await gpus(), [false, false], 'off');
  const text = await look(0, 'as text');

  ctx.assert.ok(text.rows > 5 && text.ink === 0, 'its rows in the page, no canvas');

  // on: the drawer open takes it, and the one opened after
  await flip();
  ctx.assert.equal((await ctx.peix('prefs()')).termGpu, true, 'kept');
  ctx.assert.equal((await gpus())[0], true, 'the claude on it');
  const drawn = await look(0, 'on the GPU');

  ctx.assert.equal(drawn.rows, 0, 'no row of it in the page');
  ctx.assert.ok(drawn.ink > 500, `it draws: ${drawn.ink} px`);
  ctx.assert.match(drawn.text, /❯/, 'and its screen is still read');
  await ctx.shot('gpu');

  await ctx.type('hello gpu');
  await ctx.waitFor(`window.peix.screen(0).some(row => row.includes('You said: hello gpu'))`, { what: 'its answer' });

  await ctx.key('KeyT'); // ⌥⌘T: a zsh beside it
  await ctx.waitFor(`window.peix.screen(1).some(row => /[$%❯]/.test(row))`, { what: 'the zsh prompt' });
  ctx.assert.deepEqual(await gpus(), [true, true], 'both halves on it');

  // the GPU's process gone and back: both halves' contexts lost, then given again
  await ctx.evaluate(
    `window.__lost = [${GL(0)}, ${GL(1)}].map(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context')); window.__lost.forEach(lost => lost.loseContext()); 0`,
  );

  await ctx.sleep(400);
  await ctx.evaluate(`window.__lost.forEach(lost => lost.restoreContext()); 0`);
  await ctx.sleep(400);
  ctx.assert.deepEqual(await gpus(), [true, true], 'still on it');

  for (const half of [0, 1]) {
    ctx.assert.ok((await look(half, 'given back')).ink > 100, `half ${half} draws again`);
  }

  // lost for good: as text, whole, and the other half be
  await ctx.evaluate(`window.__lost[1].loseContext(); 0`);
  await ctx.waitFor(`!window.peix.gpus()[1]`, { timeout: 8000, what: 'the zsh given up on after 3 s' });
  const fell = await look(1, 'fallen back');

  ctx.assert.ok(fell.rows > 5, 'its rows in the page again');
  ctx.assert.match(fell.text, /[$%❯]/, 'with what it held');
  ctx.assert.equal((await gpus())[0], true, 'the claude on it still');
  ctx.assert.match(await say(), /let one go/, 'and the setting says so');

  // the GPU tried again by an attach from 30 s on, twice at most — the page's clock moved on rather than waited for
  const reattach = async () => {
    await ctx.openChat(other.id);
    await ctx.openChat(chat.id);
    await ctx.waitFor(`window.peix.screen(1).some(row => /[$%❯]/.test(row))`, { what: 'the zsh attached again' });
    await ctx.settle();
  };

  const later = () =>
    ctx.evaluate(
      `window.__ahead = (window.__ahead || 0) + 31000; if (!window.__clock) { window.__clock = Date.now; Date.now = () => window.__clock() + window.__ahead; } 0`,
    );

  const loseZsh = async what => {
    await ctx.evaluate(`${GL(1)}.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); 0`);
    await ctx.waitFor(`!window.peix.gpus()[1]`, { timeout: 8000, what });
  };

  await reattach();
  ctx.assert.equal((await gpus())[1], false, 'an attach at once: still as text');
  await later();
  await reattach();
  ctx.assert.equal((await gpus())[1], true, 'an attach 30 s on: the GPU again');
  ctx.assert.ok((await look(1, 'tried again')).ink > 100, 'and it draws');
  ctx.assert.doesNotMatch(await say(), /let one go/, 'the setting no longer says so');
  await loseZsh('the second loss');
  await later();
  await reattach();
  ctx.assert.equal((await gpus())[1], true, 'tried a second time');
  await loseZsh('the third loss');
  await later();
  await reattach();
  ctx.assert.equal((await gpus())[1], false, 'not a third: as text');
  ctx.assert.match(await say(), /again and again.*opened again/, 'until the board is opened again');
  const lines = () => ctx.server.logText().match(/\] drawer [\w-]+ \((?:claude|zsh)\): the GPU let go of .*/g) || [];

  for (let waited = 0; waited < 5000 && lines().length < 5; waited += 100) await ctx.sleep(100);
  const logged = lines();

  ctx.log(logged.join('\n'));

  ctx.assert.equal(
    logged.filter(line => /given back after \d+ ms$/.test(line)).length,
    2,
    'each half given back, a line',
  );

  ctx.assert.equal(
    logged.filter(line => /\(zsh\).*for good.*from 30 s on$/.test(line)).length,
    2,
    'lost twice, tried again',
  );

  ctx.assert.equal(
    logged.filter(line => /\(zsh\).*for good \(loss 3\).*opened again$/.test(line)).length,
    1,
    'then left',
  );

  // off and on again: every drawer as text, then every one back on it
  await flip();
  ctx.assert.deepEqual(await gpus(), [false, false], 'off');
  const off = await look(0, 'off again');

  ctx.assert.ok(off.rows > 5, 'as text');
  await flip();
  ctx.assert.deepEqual(await gpus(), [true, true], 'on again, the one given up on too');
  ctx.assert.doesNotMatch(await say(), /let one go/);

  // it outlives a reload
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitPrompt();
  ctx.assert.equal((await gpus())[0], true, 'on it after a reload');

  // a board saved before it was the default held it off, turned or not: on once, then the switch is yours
  await ctx.evaluate(
    `(prefs => { prefs.termGpu = false; delete prefs.gpuOn; localStorage.setItem('peixairada-prefs', JSON.stringify(prefs)); })(JSON.parse(localStorage.getItem('peixairada-prefs')))`,
  );

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitPrompt();
  ctx.assert.equal((await gpus())[0], true, 'off from before the default: on, once');
  await flip();
  ctx.assert.equal((await gpus())[0], false, 'turned off');
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitPrompt();
  ctx.assert.equal((await gpus())[0], false, 'off after that outlives a reload');
  await flip();

  // ten terminals in tiles: eight on it
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 6400,
    height: 3600,
    deviceScaleFactor: 1,
    mobile: false,
  });

  for (let count = 3; count <= 10; count++) {
    await ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd', metaKey: true, shiftKey: ${count % 2 === 0}, bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(`window.peix.gpus().length >= ${count} && !!window.peix.xt(${count - 1})`, {
      what: `terminal ${count}`,
    });
  }

  const many = await gpus();

  ctx.assert.equal(many.filter(Boolean).length, 8, `eight of ${many.length} on it`);
  ctx.assert.equal((await gpus())[0], true, 'the first kept its own');

  // a browser with no WebGL 2
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `{ const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : get.call(this, kind, ...rest); }; }`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitPrompt();
  ctx.assert.ok(!(await gpus()).some(Boolean), 'none on it');
  ctx.assert.match(await say(), /no WebGL 2/, 'and the setting says why');

  return { text: text.cols, gpu: drawn.cols, ink: drawn.ink, many };
}
