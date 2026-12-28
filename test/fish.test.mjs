// The bar's fish alive (public/lazy/fish.js). Its body is numbers alone, so it is swum here by the clock's own steps: it
// gets where it is told, it never loses a number on the way, and it comes to rest; it turns round for what is behind it
// alone; asleep its eyes are shut and it hardly stirs. Its picture is drawn once in headless Chrome, from the board's page
// under its policy: the shaders compile, a fish is on the canvas, cut off where its water ends, and its context is given
// back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CHROME, launchChrome, SOFT_GL } from '../lib/cdp.mjs';
import { startTestServer, waitFor } from '../lib/testserver.mjs';

// by its address, so that tsc checks it where the browser's types are (public/lazy/tsconfig.json) and not here
const { Fish } = await import(new URL('../public/lazy/fish.js', import.meta.url).href);
const SPINE = 30;

/** Every number the fish holds, its spine's too, with the name of each. */
function numbers(fish) {
  const places = new Float32Array(SPINE * 4);
  const headings = new Float32Array(SPINE * 3);

  fish.spine(places, headings);

  return Object.entries({ ...fish, places: [...places], headings: [...headings] }).flatMap(([name, value]) =>
    [value]
      .flat(2)
      .filter(held => typeof held === 'number')
      .map(held => [name, held]),
  );
}

for (const fps of [60, 20]) {
  test(`a fish sent somewhere arrives, whole, and rests there: ${fps} frames a second`, () => {
    // straight, and up a steep way in bends; its feelings and its size changing as it goes
    for (const [how, toX, toY] of /** @type {['go' | 'swim', number, number][]} */ ([
      ['go', 420, 300],
      ['go', -260, 40],
      ['swim', 60, -640],
    ])) {
      const fish = new Fish({ len: 19, x: 100, y: 200 });

      fish[how](toX, toY, { hurry: 0.5, face: 1 });
      if (how === 'swim') assert.ok(fish.path.length, 'a steep way has bends');

      for (let frame = 0; frame < 20 * fps; frame++) {
        fish.len = Math.min(68, fish.len + 60 / fps);
        fish.joyTo = frame % 200 < 100 ? 1 : 0;
        fish.gaze = frame % 300 < 100 ? { x: 0, y: 0, z: 90 } : null;
        fish.step(1 / fps);
        if (frame % 50 === 0) fish.step(0); // two frames at one time
        const lost = numbers(fish).find(([, held]) => !Number.isFinite(held));

        assert.equal(lost, undefined, `frame ${frame} of ${how} ${toX}, ${toY}`);
      }

      const off = Math.hypot(fish.x - toX, fish.y - toY);
      const speed = Math.hypot(fish.vx, fish.vy);

      assert.ok(off < 4, `${how} ${toX}, ${toY}: ${off.toFixed(1)} px off`);
      assert.ok(speed < 4, `at rest: ${speed.toFixed(1)} px a second`);
      assert.equal(fish.path.length, 0);
      assert.ok(Math.cos(fish.yaw) > 0.9 && Math.abs(fish.yawV) < 0.05, 'facing the way it was asked to');
    }
  });
}

/** `seconds` of it, sixty steps each, and what `read` says of every one. */
const steps = (fish, seconds, read) =>
  Array.from({ length: seconds * 60 }, () => {
    fish.step(1 / 60);
    return read(fish);
  });

test('it turns round for what is behind it, and not to come a little back', () => {
  const fish = new Fish({ len: 68, x: 100, y: 100 });

  fish.go(100, 100, { face: 1 });
  steps(fish, 4, () => 0);
  fish.go(88, 100, { face: 1 }); // its place shifts a little
  const faced = steps(fish, 5, ({ yaw }) => Math.cos(yaw));

  assert.ok(Math.min(...faced) > 0.8, `it kept its side: ${Math.min(...faced).toFixed(2)}`);
  assert.ok(Math.abs(fish.x - 88) < 5, `and went there: ${fish.x.toFixed(1)}`);

  fish.go(-300, 100, { face: 1 });
  assert.ok(Math.min(...steps(fish, 8, ({ yaw }) => Math.cos(yaw))) < -0.8, 'far off, it heads there');
  assert.ok(Math.cos(fish.yaw) > 0.8, 'and faces you with its words again');
});

test('asleep its eyes are shut and it hardly stirs; stirred, it is up at once', () => {
  const fish = new Fish({ len: 68, x: 100, y: 100 });

  fish.go(100, 100, { face: 1 });
  steps(fish, 4, () => 0);
  const awake = fish.phase;

  steps(fish, 4, () => 0);
  const beat = fish.phase - awake;

  fish.asleepTo = 1;
  steps(fish, 4, () => 0);
  const slept = fish.phase;

  assert.ok(
    steps(fish, 4, ({ lid }) => lid).every(lid => lid > 0.99),
    'its eyes stay shut',
  );

  assert.ok(fish.phase - slept < beat / 2, 'its tail slower');
  assert.ok(Math.hypot(fish.x - 100, fish.y - 100) < 5, 'where it was');

  fish.asleepTo = 0;
  fish.blinkIn = 9;
  steps(fish, 1, () => 0);
  assert.ok(fish.lid < 0.2, `its eyes open: ${fish.lid.toFixed(2)}`);
});

test(
  'it is drawn from the board’s own page, and gives its context back',
  { timeout: 60_000, skip: !existsSync(CHROME) && `no Chrome at ${CHROME}` },
  async () => {
    const srv = await startTestServer();
    const cdp = await launchChrome({ key: srv.key, args: SOFT_GL });

    try {
      await cdp.send('Page.navigate', { url: srv.url });
      await waitFor(() => cdp.evaluate('!!window.peix').catch(() => false), { what: 'the board' });

      const seen = await cdp.evaluate(`(async () => {
        const { Fish, Renderer } = await import('/lazy/fish.js');
        const canvas = document.createElement('canvas');
        const renderer = new Renderer(canvas);
        const fish = new Fish({ len: 60, x: 300, y: 500 });
        const pixel = (across, down) => {
          const { gl } = renderer, rgba = new Uint8Array(4);
          gl.readPixels(across, down, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
          return [...rgba];
        };
        renderer.draw(fish); // no size yet: nothing, and no error
        renderer.size(200, 140, 2);
        fish.step(1 / 60);
        renderer.draw(fish);
        const said = { size: [canvas.width, canvas.height], body: pixel(200, 140), corner: pixel(2, 2), error: renderer.gl.getError(), lost: renderer.lost };
        for (const [wide, tall] of [[100, 70], [200, 140]]) renderer.size(wide, tall, 2); // empty, as at a frame's start
        renderer.draw(fish, { below: 60 }); // the water ends 60 px over the canvas's foot, short of its middle
        const ends = { under: pixel(200, 118)[3], over: pixel(200, 145)[3] };
        renderer.free();
        renderer.draw(fish);
        renderer.size(100, 70, 2);
        const none = document.createElement('canvas');
        none.getContext('2d');
        let why = '';
        try { new Renderer(none); } catch (error) { why = error.message; }
        const taken = new Renderer(document.createElement('canvas'));
        taken.gl.getExtension('WEBGL_lose_context').loseContext();
        await new Promise(resolve => setTimeout(resolve, 200));
        return { ...said, ends, freed: renderer.lost && renderer.gl.isContextLost(), why, taken: taken.lost };
      })()`);

      assert.deepEqual(seen.size, [400, 280]);
      assert.equal(seen.body[3], 255, 'the fish is in the middle');
      assert.ok(seen.body[0] > seen.body[2] + 40, `and it is orange: ${seen.body}`);
      assert.deepEqual(seen.corner, [0, 0, 0, 0], 'over nothing');
      assert.deepEqual(seen.ends, { under: 0, over: 255 }, 'nothing of it under its water, and all of it over that');
      assert.equal(seen.error, 0);
      assert.equal(seen.lost, false);
      assert.equal(seen.freed, true, 'free() gives the context back');
      assert.match(seen.why, /WebGL 2/, 'a canvas with none says so');
      assert.equal(seen.taken, true, 'a context taken back is known');
      assert.deepEqual(cdp.exceptions, []);
    } finally {
      await cdp.close();
      await srv.stop();
    }
  },
);
