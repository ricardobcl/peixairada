// A row is flat (2026-12-13: Graphite, the board's look since; a card was raised from 2026-11-03, round XXII's E4 and
// H1, to then). What this checks, in both themes: a row at rest has no ground, no hairline, no shadow and no rise, so
// its --side, for its chips, is the frame it sits on; under the pointer it is lit by a fill at once, and still nothing
// moves; the open row is a deeper fill, its title in the theme's ink and bold (2026-12-21), never its project's colour; a question keeps its
// red edge, its wash deeper under the pointer (2026-12-21; the same before), and keeps still. Shots dark and light, and under the pointer.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { cards: 'compact', cardsEven: true } };

export default async function (ctx) {
  const assert = ctx.assert;
  const out = {};
  const cwd = join(tmpdir(), 'peix-card-raised', 'raised-repo');

  const asker = spawn('sleep', ['120'], { stdio: 'ignore' });

  try {
    const at = new Date(Date.now() - 3600_000);

    makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Asking you',
        prompt: 'clean the old branches',
        reply: 'on it',
        at,
        live: { pid: asker.pid, startedAt: Date.now() - 600_000, status: 'waiting', waitingFor: 'permission prompt' },
      },
      { cwd, title: 'A ready one', prompt: 'hello', reply: 'hi', at: new Date(at.getTime() - 60_000) },
      { cwd, title: 'The open one', prompt: 'hello', reply: 'hi', at: new Date(at.getTime() - 120_000) },
    ]);

    await ctx.waitFor(
      `document.querySelectorAll('#slist > .card').length === 5 && !!document.querySelector('#slist > .card.asking')`,
      { what: 'the chats' },
    );

    const openId = await ctx.evaluate(
      `[...document.querySelectorAll('#slist > .card')].find(c => c.querySelector('.title').textContent === 'The open one').dataset.id`,
    );

    await ctx.openChat(openId);
    await ctx.settle();

    const card = title =>
      `[...document.querySelectorAll('#slist > .card')].find(c => c.querySelector('.title').textContent === '${title}')`;

    // a token as the card resolves it, read off a probe painted in it
    const token = (title, prop, value) =>
      ctx.evaluate(
        `(c => { const p = document.createElement('i'); p.style.${prop} = '${value}'; c.append(p); const v = getComputedStyle(p).${prop}; p.remove(); return v; })(${card(title)})`,
      );

    const look = title =>
      ctx
        .evaluate(
          `JSON.stringify((c => { const s = getComputedStyle(c); return { bg: s.backgroundColor, shadow: s.boxShadow, tr: s.translate, title: getComputedStyle(c.querySelector('.title')).color, weight: getComputedStyle(c.querySelector('.title')).fontWeight, tall: c.offsetHeight, side: s.getPropertyValue('--side').trim(), frame: s.getPropertyValue('--frame').trim() }; })(${card(title)}))`,
        )
        .then(JSON.parse);

    const hover = async title => {
      const point = await ctx.evaluate(
        `(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(${card(title)}.getBoundingClientRect())`,
      );

      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    };

    const away = () => ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
    const none = 'rgba(0, 0, 0, 0)';

    // the theme's halves follow the system's appearance (skinFollow, the harness's)
    const wasDark = await ctx.evaluate(`matchMedia('(prefers-color-scheme: dark)').matches`);

    for (const dark of [false, true]) {
      const name = dark ? 'dark' : 'light';

      await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: name }] });
      await ctx.waitFor(`document.documentElement.dataset.theme === '${name}'`, { what: `the ${name} half` });
      await away();
      await ctx.settle();

      // at rest: nothing but the frame under it
      const rest = await look('A ready one');

      assert.equal(rest.bg, none, `${name}: no ground at rest`);
      assert.equal(rest.shadow, 'none', `${name}: no hairline, no shadow`);
      assert.equal(rest.tr, 'none', `${name}: no rise`);
      assert.ok(rest.side && rest.side === rest.frame, `${name}: its --side is the frame (${rest.side})`);

      // the open row: a deeper fill, the theme's ink on it
      const open = await look('The open one');

      assert.equal(
        open.bg,
        await token('The open one', 'backgroundColor', 'color-mix(in srgb, var(--ink) 16%, transparent)'),
        `${name}: the open row's fill`,
      );

      assert.equal(open.shadow, 'none', `${name}: the open row has no edge`);

      assert.equal(
        open.title,
        await token('The open one', 'color', 'var(--ink)'),
        `${name}: the open row's title in the ink`,
      );

      assert.ok(+open.weight > +rest.weight, `${name}: and bold, ${open.weight} by ${rest.weight}`);
      assert.equal(open.tall, rest.tall, `${name}: its row no taller for it`);

      // a question: its red edge and its wash
      const asks = await look('Asking you');

      assert.match(asks.shadow, /inset/, `${name}: a question's red edge`);
      assert.notEqual(asks.bg, none, `${name}: and its wash`);
      await ctx.shot(`raised-${name}`, { x: 0, y: 0, width: 420, height: 520 });

      // under the pointer: lit at once, and still
      await hover('A ready one');
      const lit = await look('A ready one');

      assert.equal(
        lit.bg,
        await token('A ready one', 'backgroundColor', 'var(--g-fill)'),
        `${name}: lit by a fill at once`,
      );

      assert.equal(lit.tr, 'none', `${name}: nothing rises`);
      assert.equal(lit.shadow, 'none', `${name}: no shadow comes`);
      if (dark) await ctx.shot('raised-hover', { x: 0, y: 0, width: 420, height: 520 });

      await hover('Asking you');
      out[name] = await look('Asking you');
      assert.equal(out[name].tr, 'none', `${name}: a question keeps still`);
      assert.equal(out[name].shadow, asks.shadow, `${name}: and keeps its edge`);

      assert.equal(
        out[name].bg,
        await token('Asking you', 'backgroundColor', 'color-mix(in srgb, var(--needs) 14%, transparent)'),
        `${name}: its wash deeper, at once`,
      );
    }

    await away();

    await ctx.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: wasDark ? 'dark' : 'light' }],
    });

    return out;
  } finally {
    asker.kill();
  }
}
