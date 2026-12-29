// The fish's place on the bar (2026-12-27, js/status-bar.js's swimPose, js/fish/bar.js), on the made-up GitHub of
// scripts/pr-desk.mjs. What this checks: with nothing for you it swims, also with nothing at work;
// with something for you it comes to its post at the lane's left end, its word beside it, whole and in
// the window on a full bar at the app's least width too, never red, and said by the button over the lane; reviews are named
// in its line, out of your working hours none is; its line opens where it stands, one fish at a time, and its short word is
// back when it ends; while it thinks it has the app icon's dot, cross and star beside it; pressed, it dives, and the box
// shut, it is back at its post; on coming back its line names the chat that asks, its switch off nothing does, and a press goes there, counted
// apart, the box left shut; and under reduced motion the same poses, still, the three of its breath all there.
import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';
import { waitFor } from '../../lib/testserver.mjs';
import { deskBoard } from '../pr-desk.mjs';

const desk = deskBoard({ setup: { fish: null }, env: { DESK_MS: '1000', FISH_WAITED_MS: '0', FISH_TICK_MS: '300' } });

export const meta = { ...desk.meta, fixture: 'auto', fake: true, size: [1440, 900] };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const json = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);

  const is = pose =>
    ctx.waitFor(`document.querySelector('#sbSwim').dataset.is === '${pose}'`, { what: `it at ${pose}` });

  const set = fish =>
    run(
      `fetch('/api/config', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-peix-key': ${JSON.stringify(ctx.server.key)} }, body: ${JSON.stringify(JSON.stringify({ fish }))} }).then(answer => answer.status)`,
    );

  const answers = (reads, more = {}) =>
    writeFileSync(ctx.server.env.FAKEREADER_FILE, JSON.stringify({ reads, ...more }));

  /** Where it is in the lane, and what is beside it. */
  const lane = () =>
    json(`(lane => { const from = lane.getBoundingClientRect(), box = el => el && getComputedStyle(el).visibility !== 'hidden' ? (at => ({ left: Math.round(at.left - from.left), right: Math.round(at.right - from.left), bottom: Math.round(from.bottom - at.bottom) }))(el.getBoundingClientRect()) : null;
      return { fish: box(lane.querySelector('.swimmer')), word: box(lane.querySelector('.fishseg')), said: lane.querySelector('.fishseg')?.innerText.replace(/\\s+/g, ' ') ?? null, width: Math.round(from.width),
        says: lane.querySelector('.fhit')?.getAttribute('aria-label'), up: lane.classList.contains('fup'),
        breath: [...lane.querySelectorAll('.fbreath svg')].map(svg => +getComputedStyle(svg).opacity) }; })(document.querySelector('#sbSwim'))`);

  const strip = async name => {
    await ctx.settle();
    await ctx.shot(name, { x: 0, y: (await run('innerHeight')) - 40, width: await run('innerWidth'), height: 40 });
  };

  await run(
    `(get => { HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return kind === 'webgl2' ? null : get.call(this, kind, ...more); }; })(HTMLCanvasElement.prototype.getContext)`,
  );

  // ---- nothing at work, nothing for you: it swims, at half the pace, however long
  await is('swim');
  assert.equal(await run(`document.querySelector('#sbSwim').classList.contains('rest')`), true, 'half the pace');
  await run(`(real => { Date.now = () => real() + 61_000; })(Date.now)`);
  await run(`window.dispatchEvent(new Event('resize'))`);
  await ctx.settle();
  assert.ok((await json(`window.peix.state()`)).swim.rate > 0, 'it goes on');

  assert.match(
    await run(`document.querySelector('#sbSwim').getAttribute('aria-label')`),
    /^Nothing at work — the fish potters at half pace$/,
  );

  const [plain] = ctx.fixture.chats;
  const kid = spawn('sleep', ['90'], { stdio: 'ignore' });

  try {
    makeFixture(ctx.fixture.dir, [
      {
        cwd: plain.cwd,
        title: 'At work',
        prompt: 'go on',
        reply: 'ok',
        at: new Date(Date.now() - 60_000),
        live: { pid: kid.pid, startedAt: Date.now() - 3600_000, status: 'busy' },
        lines: id => toolLines({ id, cwd: plain.cwd, name: 'Bash', input: { command: 'npm test' }, at: new Date() }),
      },
    ]);

    await ctx.waitFor(`/^1 at work/.test(document.querySelector('#sbSwim').getAttribute('aria-label'))`, {
      what: 'one at work',
      timeout: 15_000,
    });

    assert.equal(await run(`!!document.querySelector('.fhit, .fishseg')`), false, 'the fish off: no post, no button');

    // ---- on: who waits is named, where it stands, and stays counted
    assert.equal(await set({}), 200);
    await ctx.waitFor(`document.querySelector('.fline')`, { what: 'its line', timeout: 20_000 });
    await ctx.settle();

    assert.match(
      await run(`document.querySelector('.fline').textContent`),
      /^(joel|priya) has waited on #(72|18) since [\w :]+, (joel|priya) on #(72|18) since /,
    );

    const [own, line] = await json(
      `['.swimmer', '.fline > svg'].map(q => (at => [Math.round(at.left), Math.round(at.right), Math.round(at.top)])(document.querySelector('#sbSwim ' + q).getBoundingClientRect()))`,
    );

    assert.deepEqual(own, line, 'its line’s fish stands where it does');
    await strip('line');
    await run(`document.querySelector('.fline').dispatchEvent(new PointerEvent('pointerleave'))`);
    await ctx.waitFor(`!document.querySelector('.fline')`, { what: 'the line over', timeout: 12_000 });
    await is('post');
    await ctx.settle();
    const post = await lane();

    assert.equal(post.said, '2 reviews');
    assert.ok(post.fish.left < 40 && post.word.left >= post.fish.right, `its word beside it: ${JSON.stringify(post)}`);
    assert.equal(post.says, 'Ask the fish: 2 reviews asked of you');
    await strip('post');

    assert.equal(
      await run(
        `(probe => { probe.style.color = 'var(--needs)'; document.querySelector('#sbar').append(probe); const red = getComputedStyle(probe).color; probe.remove(); return [...document.querySelectorAll('.fishseg, .fishseg *')].some(el => getComputedStyle(el).color === red); })(document.createElement('i'))`,
      ),
      false,
      'red is a chat’s question',
    );

    // ---- a full bar at the app's least width: its word whole while there is room for it, then its figure alone
    const wide = async width => {
      await ctx.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ctx.waitFor(`innerWidth === ${width}`, { what: `${width} px` });
      await ctx.settle();
    };

    // The machine's numbers are held first: a meter's figure shows from 80 % up, and one that went between two looks left
    // the lane wider than the room set for it here.
    await run(`(() => { const real = window.fetch; window.fetch = (url, options) => String(url).includes('/api/stats')
      ? Promise.resolve(new Response(JSON.stringify({ cpu: 23, mem: { used: 42, total: 100 } }), { headers: { 'content-type': 'application/json' } })) : real(url, options); })()`);

    await ctx.waitFor(
      `['CPU 23%', 'RAM 42%'].every(said => [...document.querySelectorAll('#sbar span.m')].some(meter => (meter.dataset.tip ?? meter.title).startsWith(said)))`,
      { what: 'the held numbers on the bar', timeout: 10_000 },
    );

    await wide(760);
    const free = (await lane()).width;

    for (const [room, said] of [
      [free, '2 reviews'],
      [140, '2 reviews'],
      [104, '2'],
    ]) {
      await run(`document.querySelector('#sbRight').style.paddingLeft = '${free - room}px'`);
      await wide(761); // it fits on a new width
      await wide(760);
      const at = await lane();
      const over = await run(`(bar => bar.scrollWidth - bar.clientWidth)(document.querySelector('#sbar'))`);

      assert.equal(at.said, said, `room for ${room} px`);
      assert.ok(at.fish.right < at.word.left && at.word.right <= at.width, `${room} px, whole: ${JSON.stringify(at)}`);
      assert.equal(over, 0, `${room} px: nothing off the bar`);
      await strip(`room-${room === free ? 'all' : room}`);
    }

    await run(`document.querySelector('#sbRight').style.paddingLeft = ''`);
    await wide(1440);

    // ---- pressed: its box, and it is back once that is shut
    await click('.fhit');
    assert.equal(await run(`document.querySelector('#fishBox').hidden`), false);
    answers({}, { hold: 'Hold on' });

    await run(
      `document.querySelector('#fishAsk').value = 'Hold on'; document.querySelector('#fishBox form').requestSubmit()`,
    );

    await ctx.waitFor(`document.querySelector('#fishBox [data-fb="stop"]')`, { what: 'it thinks' });

    // …and it thinks on with its box shut
    await click('#fishBox [data-fb="shut"]');
    await ctx.settle();
    const thinks = await lane();

    assert.equal(thinks.breath.length, 3, 'a dot, a cross and a star');
    assert.ok(thinks.word.left > post.word.left, 'the word makes room for them');
    assert.match(thinks.says, /it is thinking$/);
    await strip('thinks');
    await click('.fhit');
    await click('#fishBox [data-fb="stop"]');
    await ctx.waitFor(`!document.querySelector('.fbreath')`, { what: 'it no longer thinks' });
    await click('#fishBox [data-fb="shut"]');

    // ---- back after a while: the chat that asks, a press away
    await run(`window.peixFront(false, Date.now() - 30 * 60_000)`);

    appendFileSync(
      plain.file,
      `${replyLines({
        id: plain.id,
        cwd: plain.cwd,
        text: 'Rebased.\n\nShall I push it?',
        at: new Date(Date.now() + 61_000),
      })
        .map(entry => JSON.stringify(entry))
        .join('\n')}\n`,
    );

    await ctx.waitFor(`window.peix.session('${plain.id}').closing`, { what: 'its question', timeout: 15_000 });

    // …its switch off, nobody says it: not the lane either
    assert.equal(await set({ prs: true, back: false }), 200);

    await ctx.waitFor(`document.querySelector('#fishOn').checked && !document.querySelector('#fishBack').checked`, {
      what: 'the switch off',
    });

    await run(`window.peixFront(true)`);
    await ctx.sleep(900);
    assert.equal(await run(`document.querySelector('.fline, .lnews')?.textContent ?? null`), null, 'off is off');
    assert.equal(await set({ prs: true, back: true }), 200);
    await ctx.waitFor(`document.querySelector('#fishBack').checked`, { what: 'the switch on' });
    await run(`window.peixFront(false, Date.now() - 30 * 60_000)`);
    await run(`window.peixFront(true)`);
    await ctx.waitFor(`document.querySelector('.fline .outq')`, { what: 'the line on coming back' });

    assert.match(
      await run(`document.querySelector('.fline').textContent`),
      / asks Shall I push it\?$/,
      'no count of PRs',
    );

    await strip('back');

    await ctx.server.api('api/tracking', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uses: true }),
    });

    await ctx.waitFor(`!document.querySelector('#usesShow').hidden`, { what: 'the page told' });

    await click('.fline');
    await ctx.waitFor(`window.peix.state().current === '${plain.id}'`, { what: 'the chat that asks' });
    assert.equal(await run(`document.querySelector('#fishBox').hidden`), true, 'its box left shut');
    assert.equal(await run(`!!document.querySelector('.fline')`), false);

    await waitFor(
      async () => (await ctx.server.api('api/uses')).body.uses.some(use => use.what === 'fish:back' && use.times === 1),
      { what: 'its press counted, apart from a review’s', timeout: 10_000 },
    );

    // ---- reduced motion: the same poses, still
    await ctx.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });

    await ctx.reload();
    await is('post');
    await ctx.waitFor(`document.querySelector('.fishseg')`, { what: 'its word' });
    const still = await lane();

    assert.deepEqual([still.fish, still.word], [post.fish, post.word], 'at its post, as it was');

    const moving = () =>
      json(
        `document.getAnimations().filter(anim => anim.playState === 'running' && document.querySelector('#sbSwim').contains(anim.effect.target)).map(anim => anim.id || anim.animationName)`,
      );

    assert.deepEqual(await moving(), []);
    await click('.fhit');

    await run(
      `document.querySelector('#fishAsk').value = 'Hold on'; document.querySelector('#fishBox form').requestSubmit()`,
    );

    await ctx.waitFor(`document.querySelector('#fishBox [data-fb="stop"]')`, { what: 'it thinks' });
    await click('#fishBox [data-fb="shut"]');
    await ctx.waitFor(`document.querySelector('.fbreath')`, { what: 'its breath' });
    assert.deepEqual((await lane()).breath, [1, 1, 1], 'all three there');
    assert.deepEqual(await moving(), []);
    await strip('still');
    await click('.fhit');
    await click('#fishBox [data-fb="stop"]');
    await click('#fishBox [data-fb="shut"]');
  } finally {
    kid.kill();
  }

  return 'ok';
}
