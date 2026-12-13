// The drawers on the GPU through a crash of WebKit's GPU process (2026-12-13), in the app itself: two drawers on the fake
// claude and a zsh, drawn on the GPU; the GPU process killed as WebKit's own tests kill it (the probe's `gpu`); the
// board not reloaded, a line in the server's log for each context let go, and both drawers drawn on the GPU again —
// given back by WebKit, or, given up on, tried again by the next attach from 30 s on (term-gpu.js).
export const meta = { fake: true };

const BODY = half => (half ? '#termBodyB' : '#termBody');

export default async function (ctx) {
  const [other, chat] = ctx.fixture.chats;

  await ctx.board({ termGpu: true, gpuOn: 1 });
  await ctx.openChat(chat.id);
  await ctx.key('KeyC'); // ⌥⌘C: the claude, in a drawer
  await ctx.until(`peix.screen(0).some(row => row.includes('❯'))`, 'the claude prompt', 30_000);
  await ctx.key('KeyT'); // ⌥⌘T: a zsh beside it
  await ctx.until(`peix.screen(1).some(row => /[$%❯]/.test(row))`, 'the zsh prompt', 30_000);
  await ctx.until(`peix.gpus().length === 2 && peix.gpus().every(Boolean)`, 'both drawers on the GPU');

  /** How many pixels a half's canvas draws that are not its ground, read in the draw's own task; 0 with no canvas. */
  const ink = half =>
    ctx.js(`return await new Promise(done => {
      const canvas = document.querySelector('${BODY(half)} .xterm-screen canvas:not(.xterm-link-layer)'), xt = peix.xt(${half});
      if (!canvas || !xt) return done(0);
      const heard = xt.onRender(() => {
        heard.dispose();
        const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
        copy.drawImage(canvas, 0, 0);
        const { data } = copy.getImageData(0, 0, canvas.width, canvas.height);
        let count = 0;
        for (let at = 4; at < data.length; at += 4) if (Math.abs(data[at] - data[0]) + Math.abs(data[at + 1] - data[1]) > 60) count++;
        done(count);
      });
      xt.refresh(0, xt.rows - 1);
      setTimeout(() => done(-1), 3000);
    })`);

  const before = [await ink(0), await ink(1)];

  ctx.assert.ok(
    before.every(count => count > 100),
    `both draw on the GPU before: ${before}`,
  );

  const pid = await ctx.ask('gpu');

  ctx.assert.ok(pid > 0, `WebKit runs a GPU process for them: ${pid}`);
  await ctx.js(`window.__beforeCrash = true; return true`);

  const lines = () =>
    ctx.server
      .logText()
      .split('\n')
      .filter(line => /the GPU let go/.test(line));

  const killedAt = Date.now();

  await ctx.ask('gpu', { kill: true });

  // each context lost: given back within WebKit's own retries, or given up on by xterm's addon after 3 s
  await ctx.until(`peix.gpus().length === 2`, 'the drawers still there');

  const heard = await (async () => {
    for (let waited = 0; waited < 15_000; waited += 200) {
      if (lines().length >= 2) return lines();
      await new Promise(resolve => setTimeout(resolve, 200));
    }

    return lines();
  })();

  ctx.log(heard.join('\n'));
  ctx.assert.ok(heard.length >= 2, `a line in the server's log for each drawer's context: ${heard.length}`);
  ctx.assert.equal(await ctx.js(`return !!window.__beforeCrash`), true, 'the board was not loaded again');
  const fell = heard.filter(line => /for good/.test(line)).length;

  if (fell) {
    // given up on: as text, until an attach from 30 s on tries the GPU again
    await new Promise(resolve => setTimeout(resolve, Math.max(0, killedAt + 31_000 - Date.now())));
    await ctx.openChat(other.id);
    await ctx.openChat(chat.id);
  }

  await ctx.until(`peix.gpus().length === 2 && peix.gpus().every(Boolean)`, 'both drawers on the GPU again', 20_000);
  await ctx.settle();
  const after = [await ink(0), await ink(1)];

  ctx.assert.ok(
    after.every(count => count > 100),
    `both draw on the GPU again: ${after}`,
  );

  const again = await ctx.ask('gpu');

  ctx.assert.ok(again > 0 && again !== pid, `a new GPU process: ${pid} → ${again}`);
  await ctx.shot('after');
  return { pid, again, fell, before, after };
}
