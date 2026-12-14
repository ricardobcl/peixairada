// The clauding light (2026-09-29), in Graphite's look since 2026-12-13. Two clauding chats in a project with a colour and
// a few ready ones under them. A clauding row has no ring (.rg, the old light round the row, is not shown) and wears no
// project colour but its square: its state glyph (.trow::before) turns, by the `ring` animation the ring ran; a ready
// row has no ring and its glyph keeps still. The open card's glyph turns too, and a turn that ends stops it.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';

export const meta = { realMotion: true, server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-light', 'light-repo');
  const now = Date.now();

  mkdirSync(cwd, { recursive: true });
  const projects = { 'light-repo': { color: '#2f7fd8' } };

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projects }),
  });

  const sleeps = [0, 1].map(() => spawn('sleep', ['120'], { stdio: 'ignore' }));
  const live = index => ({ pid: sleeps[index].pid, startedAt: now - 3600_000 });

  const busy = (index, title, ago) => ({
    cwd,
    title,
    prompt: `do ${title}`,
    reply: 'on it',
    at: new Date(now - ago),
    live: live(index),
    lines: id =>
      toolLines({
        id,
        cwd,
        name: 'Bash',
        input: { command: 'npm test', description: 'test' },
        at: new Date(now - 5_000),
      }),
  });

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      busy(0, 'Open and clauding', 60_000),
      busy(1, 'Clauding beside it', 90_000),
      ...Array.from({ length: 8 }, (_, index) => ({
        cwd,
        title: `Ready ${index + 1}`,
        prompt: `question ${index + 1}, long enough to give the card a line or two of prompt`,
        reply: 'A reply long enough to take the card to three lines of its own, so the list runs past the window.',
        at: new Date(now - (index + 3) * 600_000),
      })),
    ]);

    const [open] = chats;

    await ctx.waitFor(`document.querySelectorAll('#slist > .card.working').length === 2`, {
      what: 'the two clauding cards',
    });

    await ctx.waitFor(
      `document.querySelector('#slist > .card.working').style.getPropertyValue('--repo') === '#2f7fd8'`,
      { what: "the project's colour, from the setup" },
    );

    // 1 · on a card that is not open: no ring, the glyph turning
    const row = sel =>
      `(c => ({ ring: getComputedStyle(c.querySelector(':scope > .rg')).display, glyph: getComputedStyle(c.querySelector('.trow'), '::before').animationName }))(document.querySelector('${sel}'))`;

    out.clauding = await ctx.evaluate(`JSON.stringify(${row('#slist > .card.working')})`).then(JSON.parse);

    ctx.assert.deepEqual(out.clauding, { ring: 'none', glyph: 'ring' }, 'a clauding row: no ring, its glyph turning');

    ctx.assert.equal(
      await ctx.evaluate(
        `getComputedStyle(document.querySelector('#slist > .card.working:not(.active)')).backgroundColor`,
      ),
      'rgba(0, 0, 0, 0)',
      'and no ground in its colour',
    );

    out.ready = await ctx.evaluate(`JSON.stringify(${row('#slist > .card:not(.working)')})`).then(JSON.parse);
    ctx.assert.deepEqual(out.ready, { ring: 'none', glyph: 'none' }, 'a ready row: no ring, its glyph still');

    // 2 · open it: the open card's glyph turns as well
    await ctx.openChat(open.id);
    await ctx.settle();

    ctx.assert.deepEqual(
      await ctx.evaluate(`JSON.stringify(${row('#slist > .card.active')})`).then(JSON.parse),
      { ring: 'none', glyph: 'ring' },
      'the open card: its glyph turning',
    );

    await ctx.shot('open', { x: 0, y: 0, width: 640, height: 140 });

    // the turn ends: the glyph stops
    appendFileSync(
      open.file,
      `${replyLines({ id: open.id, cwd, text: 'Done.', at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

    await ctx.waitFor(
      `!document.querySelector('#slist > .card.active').classList.contains('working') && getComputedStyle(document.querySelector('#slist > .card.active .trow'), '::before').animationName === 'none'`,
      { what: 'the glyph still when the turn ends', timeout: 8000 },
    );

    return out;
  } finally {
    for (const child of sleeps) child.kill();
  }
}
