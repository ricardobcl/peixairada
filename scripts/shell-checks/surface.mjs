// A program's own picture in a plugin's place, in the real shell (2026-12-23, handle.surfaceIn → `surface` and the pane):
// examples/surface's, built here. Over its box by the window's pixels, the right way up; a press goes to the program and
// what that changed shows; a key too; a dialog lowers it, its box left with a still of it. A program that says another
// word shows nothing. The place shut, the app lets go of its port and the program ends.
import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { inkOf } from '../../lib/paneplace.mjs';

export const meta = {};

const [RED, BLUE] = ['ff0000', '0000ff'];
const SOURCE = fileURLToPath(new URL('../../examples/surface/painter.c', import.meta.url));

export default async function (ctx) {
  const painter = join(tmpDir('peix-painter-'), 'painter');
  const painters = [];

  execFileSync('cc', ['-O2', SOURCE, '-o', painter, '-framework', 'IOSurface', '-framework', 'CoreFoundation']);

  const paint = ({ name, word }) => {
    const child = spawn(painter, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    const one = { child, heard: '', ended: false };

    child.stdin.write(`${name}\n${word}\n`);
    child.stdout.on('data', data => (one.heard += data));
    child.on('close', () => (one.ended = true));
    painters.push(one);
    return one;
  };

  try {
    await ctx.board();

    const told = await ctx.js(`window.__said = [];
      window.__acme = window.peix.ext.register('acme', { places: [{ id: 'home', title: 'Acme', area: 'main', icon: '',
        open: el => { el.innerHTML = '<div style="display:grid;place-items:center;height:100%"><div class="glass" style="width:210px;height:420px;border-radius:30px"></div></div>'; } }] });
      window.__acme.openPlace('home');
      window.__screen = await window.__acme.surfaceIn(document.querySelector('#xmain .glass'),
        { onShow: () => window.__said.push('shown'), onEnd: () => window.__said.push('gone') });
      return { name: window.__screen.name, word: window.__screen.word }`);

    const key = await waitFor(async () => Object.keys((await ctx.win()).panes).find(one => /^srf\d+:acme$/.test(one)), {
      what: 'its view',
    });

    const said = () => ctx.js(`return window.__said`);

    // ---- the wrong word: nothing taken
    const stranger = paint({ name: told.name, word: '0'.repeat(32) });

    await new Promise(done => setTimeout(done, 400));
    ctx.assert.deepEqual(await said(), []);
    stranger.child.kill();

    const program = paint(told);

    await waitFor(async () => (await said()).includes('shown'), { what: 'its first picture' });

    const box = await ctx.js(
      `const r = document.querySelector('#xmain .glass').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }`,
    );

    /** The two colours down the middle of its box, as the window shows them: [first, second], each {at, len} in points. */
    const halves = async (upper, lower, off = 40) => {
      const { zoom } = await ctx.win();

      await ctx.ask('shot');
      const down = await ctx.ask('runs', { down: true, at: (box.left + box.width / 2) * zoom });

      const run = colour =>
        down
          .filter(one => one.c.every((channel, index) => Math.abs(channel - inkOf(colour)[index]) <= off))
          .sort((left, right) => right.len - left.len)[0];

      const [first, second] = [run(upper), run(lower)];
      const near = (value, wanted) => Math.abs(value - wanted * zoom) <= 3;

      return first &&
        second &&
        near(first.at, box.top) &&
        near(first.len, box.height / 2) &&
        near(second.len, box.height / 2)
        ? first.at < second.at
        : false;
    };

    await waitFor(() => halves(RED, BLUE), { what: 'over its box, the right way up', timeout: 10_000 });
    ctx.assert.equal(Math.round((await ctx.win()).panes[key].corner), 30, "its box's corners");
    await ctx.shot('surface');

    // ---- the hand: a press where it was, then what it changed
    await ctx.ask('hand', { key, kind: 'down', x: 0.25, y: 0.75 });
    await ctx.ask('hand', { key, kind: 'up', x: 0.25, y: 0.75 });
    await waitFor(() => /^1 0\.250 0\.750/m.test(program.heard), { what: 'the press' });
    await waitFor(() => /^3 0\.250 0\.750/m.test(program.heard), { what: 'the release' });
    await waitFor(() => halves(BLUE, RED), { what: 'what it changed, on the window', timeout: 10_000 });
    await ctx.ask('hand', { key, kind: 'scroll', x: 0.5, y: 0.25, dy: -42, phase: 1 });

    await waitFor(() => /^4 0\.500 0\.250 1 0\.000 -0\.100/m.test(program.heard), {
      what: 'a scroll, a tenth of it up',
    });

    await ctx.ask('hand', { key, kind: 'key', chars: 'é', code: 14 });
    await waitFor(() => /^7 .* é$/m.test(program.heard), { what: 'a key' });

    // ---- a dialog: down, a still in its box; shut, up again
    await ctx.js(`document.querySelector('#ctxm').showModal(); window.dispatchEvent(new Event('resize')); return true`);
    await ctx.js(`window.__screen.put(document.querySelector('#xmain .glass')); return true`);
    await waitFor(async () => !(await ctx.win()).panes[key].up, { what: 'lowered' });

    ctx.assert.match(
      await ctx.js(`return document.querySelector('#xmain .glass').style.background`),
      /^url\("data:image\/jpeg/,
    );

    await waitFor(() => halves(BLUE, RED, 100), {
      what: 'its still, in the page, as dim as the rest',
      timeout: 10_000,
    });

    await ctx.shot('surface-lowered');
    await ctx.js(`document.querySelector('#ctxm').close(); return true`);
    await waitFor(async () => (await ctx.win()).panes[key].up, { what: 'up again' });

    ctx.assert.equal(
      await waitFor(
        async () =>
          (await ctx.js(`return document.querySelector('#xmain .glass').style.background || 'none'`)) === 'none',
        {
          what: 'its still let go',
        },
      ),
      true,
    );

    // ---- its box moved, as large as it was
    const { x } = (await ctx.win()).panes[key];

    await ctx.js(`document.querySelector('#xmain .glass').parentElement.style.marginRight = '200px'; return true`);
    await waitFor(async () => Math.abs((await ctx.win()).panes[key].x - x) > 90, { what: 'after its box' });
    await ctx.js(`document.querySelector('#xmain .glass').parentElement.style.marginRight = ''; return true`);
    await waitFor(async () => (await ctx.win()).panes[key].x === x, { what: 'and back' });

    // ---- its program gone, another joins; then the place shut
    program.child.kill();
    await waitFor(async () => (await said()).includes('gone'), { what: 'told that it went' });
    const next = paint(told);

    await waitFor(async () => (await said()).filter(one => one === 'shown').length === 2, { what: 'another joined' });
    await waitFor(() => halves(RED, BLUE), { what: 'its picture', timeout: 10_000 });
    await ctx.js(`window.__acme.closePlace(); return true`);
    await waitFor(async () => !(await ctx.win()).panes[key], { what: 'let go of with its place' });
    await waitFor(() => next.ended, { what: 'the program, its app gone' });
    ctx.assert.ok(!ctx.appLog().includes(told.word), 'no word in the log');
    return { heard: program.heard.split('\n').length };
  } finally {
    for (const { child } of painters) child.kill();
  }
}
