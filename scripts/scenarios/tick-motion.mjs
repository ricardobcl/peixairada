// A tick's motion is one motion (2026-12-06): into a shut Done lane the card folds with its ✓ drawn — the fold's move
// into its wrapper starts no CSS animation over — and settles as the list's other motions do (--ease-out); into an
// open one the new done card dims over its slide (`ticked`), its button coming in, rather than at once.
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeFixture } from '../fixture.mjs';

export const meta = { realMotion: true, server: true, fixture: 'auto', prefs: { lanesShut: ['idle', 'done'] } };

const card = title =>
  `[...document.querySelectorAll('#slist > .card')].find(el => el.querySelector('.title')?.textContent.includes(${JSON.stringify(title)}))`;

export default async function (ctx) {
  const cwd = join(tmpdir(), 'peix-tick-motion', 'motion-repo');
  const ago = minutes => new Date(Date.now() - minutes * 60_000);

  makeFixture(ctx.fixture.dir, [
    { cwd, title: 'First', prompt: 'one', reply: 'done one', at: ago(10) },
    { cwd, title: 'Second', prompt: 'two', reply: 'done two', at: ago(20) },
  ]);

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length >= 4`, { what: 'the cards' });
  await ctx.settle();
  const out = {};

  // ---- into the shut lane: the old node folds, its ✓ drawn throughout, on the list's easing ----
  await ctx.evaluate(`(() => {
    const act = ${card('First')}.querySelector('.act');
    const frames = window.__fold = [];
    const look = () => {
      const wrap = act.closest('.leaving');
      if (wrap && act.isConnected) frames.push({ dash: getComputedStyle(act.querySelector('.tk path')).strokeDashoffset, easing: wrap.getAnimations().find(anim => anim.id === 'leave')?.effect.getTiming().easing });
      if (act.isConnected && frames.length < 12) requestAnimationFrame(look); else frames.done = true;
    };
    act.click();
    requestAnimationFrame(look);
  })()`);

  await ctx.waitFor('window.__fold.done', { what: 'the fold' });
  const fold = await ctx.evaluate('window.__fold');

  const dashes = fold.map(frame => parseFloat(frame.dash));

  out.fold = { frames: fold.length, dashes, easing: fold[0]?.easing };
  // painted with no GPU, a fold can be two frames in Firefox
  ctx.assert.ok(out.fold.frames >= (ctx.firefox ? 1 : 3), `the card folded in sight: ${JSON.stringify(out.fold)}`);

  // the stroke carries on where it was (it may still be finishing as the fold starts), never drawn again from nothing
  ctx.assert.ok(
    dashes.every((dash, index) => dash < 14 && (!index || dash <= dashes[index - 1])),
    `its ✓ never drawn again during the fold: ${dashes.join(', ')}`,
  );

  ctx.assert.equal(dashes.at(-1), 0, 'and whole by its end');
  ctx.assert.equal(out.fold.easing, 'cubic-bezier(0.2, 0.7, 0.2, 1)', 'the fold settles as the slide does');

  // ---- into the open lane: the new done card dims over its slide, its button coming in ----
  await ctx.evaluate(`document.querySelector('.gsep.lane[data-lane="done"]').click()`);

  await ctx.waitFor(`!document.querySelector('.gsep.lane[data-lane="done"]').classList.contains('shut')`, {
    what: 'Done open',
  });

  await ctx.settle();

  await ctx.evaluate(`(() => {
    const was = ${card('Second')};
    window.__dim = null;
    const look = () => {
      const now = ${card('Second')};
      if (now && now !== was) {
        const act = now.querySelector('.act');
        window.__dim = { ticked: now.classList.contains('ticked'), filter: getComputedStyle(now).filter, names: now.getAnimations().map(anim => anim.animationName).filter(Boolean), act: act ? Number(getComputedStyle(act).opacity) : null };
        return;
      }
      requestAnimationFrame(look);
    };
    was.querySelector('.act').click();
    requestAnimationFrame(look);
  })()`);

  out.dim = await ctx.waitFor('window.__dim', { what: 'the new done card' });
  ctx.assert.ok(out.dim.ticked && out.dim.names.includes('ticked'), 'the new node is ticked');
  ctx.assert.notEqual(out.dim.filter, 'saturate(0.45)', 'not dimmed at once');

  out.after = await ctx.waitFor(
    `(() => { const el = ${card('Second')}; return el && !el.classList.contains('ticked') && getComputedStyle(el).filter === 'saturate(0.45)' && { filter: getComputedStyle(el).filter }; })()`,
    { what: 'dimmed, the class let go' },
  );

  return out;
}
