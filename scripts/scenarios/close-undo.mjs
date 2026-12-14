// A zsh closed can come back (2026-12-14): its × hides its tab at once, the server holds its end (UNDO_CLOSE_MS, four
// seconds here) and the strip says "zsh closed · Undo" where it stood — the column's one strip when its pane folded
// with it. Undo brings the same shell back where it was, beside the chat again, what it printed still on its screen;
// left, the words go when the time is up, the strip with them, and the shell ends.
import { userInfo } from 'node:os';
import { basename } from 'node:path';

export const meta = { server: true, fake: true, fixture: 'auto', env: { UNDO_CLOSE_MS: '4000' } };

const LOGIN = basename(userInfo().shell || 'zsh'); // the login shell the server names a tab by (LOGIN_SHELL): never "zsh" here

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const out = {};

  const kinds = () => ctx.peix('state().strips').then(strips => strips.map(keys => keys.map(key => key.split(':')[0])));
  const zshOf = async id => (await ctx.server.terminals()).find(term => term.id === id);

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  // a zsh beside the chat, something printed in it
  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, { what: 'the zsh beside' });
  await ctx.waitFor(`window.peix.screen(1).some(r => /[$%❯]/.test(r))`, { what: 'its prompt' });
  await ctx.type('echo kept-1234\r', 1);
  await ctx.waitFor(`window.peix.screen(1).some(r => /^kept-1234/.test(r.trim()))`, { what: 'what it printed' });
  const id = (await ctx.peix('state().halves'))[1].split(':')[1];

  // its ×: the tab goes at once, its pane folds, and the one strip says it can come back
  await ctx.evaluate(`document.querySelector('#ptabsB .ptab.on .x').click()`);
  await ctx.waitFor(`!!document.querySelector('#ptabs .pundo')`, { what: 'zsh closed · Undo' });
  ctx.assert.equal(await ctx.peix('state().split'), false, 'its pane folded with it');

  out.said = await ctx.evaluate(
    `({ text: document.querySelector('#ptabs .pundo').textContent, strip: !document.querySelector('#ptabs').hidden, tabs: document.querySelectorAll('#ptabs .ptab').length })`,
  );

  ctx.assert.deepEqual(
    out.said,
    { text: `${LOGIN} closedUndo`, strip: true, tabs: 1 },
    'the one strip says so; no tab counted',
  );

  const held = await zshOf(id);

  ctx.assert.ok(held.closing && held.exited === null, `held, still running: ${JSON.stringify(held)}`);
  await ctx.settle();
  await ctx.shot('1-closed', { x: 420, y: 40, width: 1040, height: 60 });

  // Undo: the same shell, beside the chat again, the keys in it, what it printed still there
  await ctx.evaluate(`document.querySelector('#ptabs .pundo-b').click()`);

  await ctx.waitFor(`window.peix.state().split === true && window.peix.term(1).ws === 1`, {
    what: 'back beside the chat',
  });

  ctx.assert.deepEqual(await kinds(), [['chat'], ['shell']], 'its tab where it was');
  ctx.assert.equal((await ctx.peix('state().halves'))[1], `shell:${id}`, 'the same shell');
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'the keys in it');
  await ctx.waitFor(`window.peix.screen(1).some(r => /^kept-1234/.test(r.trim()))`, { what: 'what it printed, kept' });
  ctx.assert.equal((await zshOf(id)).closing, null, 'kept by the server');
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.pundo')`), false, 'the words gone');

  // ⌘W, and left: the words go when the time is up, the strip with them, and the shell ends
  ctx.assert.equal(await ctx.evaluate(`window.peixKey('KeyW', 'cmd')`), true, '⌘W closes it');
  await ctx.waitFor(`!!document.querySelector('#ptabs .pundo')`, { what: 'zsh closed · Undo again' });
  await ctx.waitFor(`!document.querySelector('.pundo')`, { what: 'the words gone with the time', timeout: 8000 });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#ptabs').hidden`), true, 'the chat alone: no strip');

  for (let tries = 0; (await zshOf(id))?.exited == null; tries++) {
    ctx.assert.ok(tries < 40, 'the shell ended');
    await ctx.sleep(150);
  }

  return out;
}
