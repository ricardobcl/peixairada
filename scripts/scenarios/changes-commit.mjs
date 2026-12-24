// One commit in the changes tab (openCommit): the route that says which hashes git knows, then one of them opened beside
// the chat: its message, who wrote it and when, its diff, and nothing that writes: no Commit…, no Push, no + on a line,
// the review of the folder's diff put aside. The tab says which commit it is and its menu has it ticked; ⌘F finds a word
// of the message and one of the diff; a reload keeps it; ⌥⌘D, or another scope, and it is the folder's changes again,
// the scope kept as the preference being the one it was. A hash git does not have says so.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const repo = join(realpathSync(tmpDir('peix-cmt-')), 'shop');

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=Mara Lind', '-c', 'user.email=m@t', ...args], { stdio: 'pipe' })
    .toString()
    .trim();

mkdirSync(join(repo, 'src'), { recursive: true });
git('init', '-q', '-b', 'main');
writeFileSync(join(repo, 'src', 'cart.js'), 'export const total = items => items.length;\n');
git('add', '.');
git('commit', '-q', '-m', 'base');
writeFileSync(join(repo, 'src', 'cart.js'), 'export const total = (items, tax) => items.length * (1 + tax);\n');
writeFileSync(join(repo, 'src', 'tax.js'), 'export const VAT = 0.23;\n');
git('add', '.');

git(
  'commit',
  '-q',
  '-m',
  'Add <tax> to the cart total',
  '-m',
  'The total was the count of its lines, with no tax in it.\n\n* VAT is a constant for now\n* rounding is the next one',
);

const sha = git('rev-parse', 'HEAD');

writeFileSync(join(repo, 'README.md'), '# shop\n');

export const meta = { server: true, fixture: 'auto', prefs: { changesScope: 'uncommitted' } };

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd: repo,
      title: 'Tax in the cart',
      prompt: 'add the tax',
      reply: `Done in ${sha.slice(0, 7)}.`,
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const [{ id }] = chats;

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'its card' });
  await ctx.openChat(id);

  out.known = await ctx.server.post(`/api/sessions/${id}/commits`, { shas: [sha.slice(0, 7), '1234567', 'main'] });
  assert.deepEqual(out.known.known ?? out.known.body?.known, { [sha.slice(0, 7)]: sha }, JSON.stringify(out.known));

  // the folder's own first, with a comment of its review
  await ctx.key('KeyD');
  await ctx.waitFor(`document.querySelector('#chg .cfile[data-path="README.md"] .dlp')`, { what: 'the folder’s diff' });
  await ctx.evaluate(`document.querySelector('#chg .dlp').click()`);

  await ctx.evaluate(
    `(el => { el.value = 'say more'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true })); })(document.querySelector('#chg .lnote textarea'))`,
  );

  await ctx.waitFor(`document.querySelector('#chg .crev')`, { what: 'the review’s bar' });

  const look = () =>
    ctx.evaluate(
      `(() => {
        const chg = document.querySelector('#chg');
        const shown = [...chg.querySelectorAll('.tbar [data-bar]:not([data-more])')].map(button => button.dataset.bar);
        return {
          title: chg.querySelector('.tbt').textContent.trim(), scope: chg.querySelector('[data-bar="scope"]').textContent.trim(), acts: shown.filter(id => !['scope', 'files'].includes(id)),
          subject: chg.querySelector('.cmsg b')?.textContent, who: chg.querySelector('.cmsg .who')?.textContent, body: chg.querySelector('.cmsg p')?.textContent,
          files: [...chg.querySelectorAll('.cfile')].map(file => file.dataset.path), writes: chg.querySelectorAll('.dlp, .lcmt, .lnote, .crev, .cgone').length,
        };
      })()`,
    );

  await ctx.evaluate(`window.peix.commit('${sha.slice(0, 7)}')`);
  await ctx.waitFor(`document.querySelector('#chg .cmsg')`, { what: 'the commit' });
  await ctx.settle();
  out.commit = await look();
  const { who, ...commit } = out.commit;

  assert.deepEqual(commit, {
    title: sha.slice(0, 7),
    scope: 'one commit',
    acts: [],
    subject: 'Add <tax> to the cart total',
    body: 'The total was the count of its lines, with no tax in it.\n\n* VAT is a constant for now\n* rounding is the next one',
    files: ['src/cart.js', 'src/tax.js'],
    writes: 0,
  });

  assert.match(who, new RegExp(`^Mara Lind · .*${new Date().getFullYear()}`));
  assert.deepEqual((await ctx.peix('state()')).halves, ['chat', 'changes'], 'beside the chat');
  assert.equal((await ctx.peix('prefs()')).changesScope, 'uncommitted', 'the scope preferred is not touched');
  await ctx.shot('commit');

  // the find: the message's words and the diff's
  await ctx.evaluate(`document.querySelector('#chg .cmsg').click()`);

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', metaKey: true, bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelector('.fbox input')`, { what: 'the find box' });

  await ctx.evaluate(
    `(el => { el.value = 'vat'; el.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('.fbox input'))`,
  );

  await ctx.waitFor(`document.querySelector('.fnum')?.textContent === '1 of 2'`, {
    what: 'the message’s and the line’s',
  });

  assert.ok(
    await ctx.evaluate(`!![...CSS.highlights.get('findnow')][0].startContainer.parentElement.closest('.cmsg p')`),
    'the message first',
  );

  await ctx.evaluate(
    `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
  );

  // the menu has it ticked; dark
  await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);
  await ctx.evaluate(`document.querySelector('#chg [data-bar="scope"]').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the scopes' });
  await ctx.settle();

  assert.match(
    await ctx.evaluate(`document.querySelector('#ctxm [aria-checked="true"]').textContent`),
    /^Add <tax> to the cart total/,
  );

  await ctx.shot('menu-dark');
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  await ctx.evaluate(`document.documentElement.dataset.theme = 'light'`);

  await ctx.sleep(500); // the tabs are kept a moment after a change (keepTabsSoon)
  await ctx.reload();
  await ctx.waitFor(`document.querySelector('#chg .cmsg')`, { what: 'the commit after a reload', timeout: 15_000 });

  // ⌥⌘D: the folder's changes, the review where it was
  await ctx.key('KeyD');
  await ctx.waitFor(`document.querySelector('#chg .cfile[data-path="README.md"]')`, { what: 'the folder’s again' });
  out.back = await look();
  assert.equal(out.back.scope, 'uncommitted');
  assert.equal(out.back.subject, undefined, 'no message over it');

  assert.ok(
    await ctx.evaluate(`!!document.querySelector('#chg .lcmt') && !!document.querySelector('#chg .crev')`),
    'and the review',
  );

  await ctx.evaluate(`window.peix.commit('1234567')`);

  await ctx.waitFor(`/^git has no commit 1234567/.test(document.querySelector('#chg .cempty')?.textContent || '')`, {
    what: 'a hash git does not have, said',
  });

  await ctx.evaluate(`window.peix.commit('not a hash')`);
  assert.equal((await look()).title, '1234567', 'no hash, nothing');
  return out;
}
