// ⌥⌘⏎ with something selected beside the chat (chat/pick-block.js): in the diff it is the lines' code, with no number and
// no + or −, over several lines too; in a zsh, what its terminal has selected. Words that are no query say so. The
// reply's own block is taken only with nothing selected where the keys are, a selection forgotten elsewhere aside.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const repo = join(realpathSync(tmpDir('peix-offer-beside-')), 'shop');

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

mkdirSync(repo);
writeFileSync(join(repo, 'README.md'), '# Shop\n');
git('init', '-q', '-b', 'main');
git('add', '.');
git('commit', '-qm', 'base');

writeFileSync(
  join(repo, 'README.md'),
  '# Shop\n\nBefore a push, by hand:\n\n    select id from orders;\n    select id from parcels;\n',
);

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { changesScope: 'uncommitted' } };

export default async function (ctx) {
  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd: repo,
      title: 'Checks',
      prompt: 'x',
      reply: 'Look:\n\n```sql\nselect now() from orders\n```',
      at: new Date(),
    },
  ]);

  const [{ id }] = chats;

  await ctx.evaluate(`(() => {
    window.pressed = [];
    window.peix.ext.register('acme', {
      blocks: block => block.kind !== 'sql' ? null : { label: 'Run orders', fn: given => window.pressed.push(given) },
    });
  })()`);

  await ctx.waitFor(`window.peix.session('${id}')`, { what: 'the chat' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelector('#log pre')`, { what: 'its block' });

  const press = () =>
    ctx.evaluate(
      `(document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, metaKey: true, altKey: true, bubbles: true, cancelable: true }))`,
    );

  let count = 0;

  const taken = async () => {
    await ctx.waitFor(`window.pressed.length === ${++count}`, { what: `press ${count}` });
    return ctx.evaluate(`window.pressed.at(-1).text`);
  };

  /** From the start of `from` to the end of `to`, in the diff's lines. */
  const select = (from, to) =>
    ctx.evaluate(`(() => {
      const spot = (words, end) => {
        const code = [...document.querySelectorAll('#chg .dl code')].find(one => one.textContent.includes(words));
        const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
        let left = code.textContent.indexOf(words) + (end ? words.length : 0);
        let node = walker.nextNode();

        while (left > node.length || (!end && left === node.length)) { left -= node.length; node = walker.nextNode(); }
        return [node, left];
      };
      getSelection().setBaseAndExtent(...spot(${JSON.stringify(from)}, false), ...spot(${JSON.stringify(to)}, true));
    })()`);

  await ctx.key('KeyD');
  await ctx.waitFor(`document.querySelectorAll('#chg .dl.add').length === 5`, { what: 'the diff' });
  await ctx.waitFor(`document.activeElement === document.querySelector('#chg')`, { what: 'the keys in it' });

  await press();
  ctx.assert.equal(await taken(), 'select now() from orders', 'nothing selected: the reply’s own');
  await select('select id from orders', 'from orders;');
  await ctx.shot('in-the-diff');
  await press();
  ctx.assert.equal(await taken(), 'select id from orders;');
  await select('select id from orders', 'from parcels;');
  await press();

  ctx.assert.equal(
    await taken(),
    'select id from orders;\n    select id from parcels;',
    'two lines, no number and no sign in them',
  );

  await select('Before', 'push');
  await press();

  await ctx.waitFor(`document.querySelector('.note')?.textContent === 'What you selected is no query or command'`, {
    what: 'why nothing is taken',
  });

  await select('select id from orders', 'from orders;');
  await ctx.evaluate(`document.activeElement.blur()`);
  await press();
  ctx.assert.equal(await taken(), 'select now() from orders', 'the keys elsewhere: the reply’s own');

  // ---- a zsh
  await ctx.key('KeyT');
  await ctx.waitFor(`/^shell:/.test(window.peix.state().tab)`, { what: 'the zsh' });
  const half = (await ctx.peix('state()')).focusG;

  await ctx.waitFor(`document.activeElement?.closest('.xterm')`, { what: 'the keys in it' });
  await ctx.waitFor(`window.peix.screen(${half}).some(Boolean)`, { what: 'its prompt' });

  await ctx.evaluate(`new Promise(done => {
    const xt = window.peix.xt(${half});

    xt.write('\\r\\nselect id from carts\\r\\n', () => {
      const buffer = xt.buffer.active;

      xt.select(0, buffer.baseY + buffer.cursorY - 1, 'select id from carts'.length);
      done();
    });
  })`);

  await press();
  ctx.assert.equal(await taken(), 'select id from carts', 'what the zsh has selected');
  return { count };
}
