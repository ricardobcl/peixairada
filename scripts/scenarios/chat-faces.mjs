// A chat's icon that is a person's GitHub face (2026-12-14). Three chats: one on a PR ana wrote and rui reviewed, one on a
// PR of eva's, one on none. The popover's People row: those on the chat's own PRs first, then the others', and an @ that
// puts one in the search. A face picked is the header's mark, round, and goes before the title on the card, no taller for
// it. A search finds people by the start of a word beside the emoji, ⏎ taking the first; an @ finds people alone, a row
// each with their name, ↓ going one at a time, then whom GitHub has for it: by name in the repos, and a login typed
// whole; nobody is said. The face another chat wears is offered, never among Recent; an emoji takes its place. GitHub is
// the fakes; the faces are data: images, so nothing is fetched.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startFakeGitHub } from '../fakes/fakegithub.mjs';
import { makeFixture } from '../fixture.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const gh = await startFakeGitHub({
  users: ['me', 'ana', 'rui', 'eva', 'joao-reis', 'zoe'],
  repos: { 'acme/app': { perms: { me: 'push', ana: 'push', 'joao-reis': 'push' } } },
  names: { 'joao-reis': 'João Reis', zoe: 'Zoe Lima' },
});

const dir = tmpDir('peix-faces-');
const prs = join(dir, 'prs.json');
const ago = min => new Date(Date.now() - min * 60_000).toISOString();
const face = login => ({ login, __typename: 'User', avatarUrl: gh.user(login).avatar_url });

writeFileSync(
  prs,
  JSON.stringify({
    'acme/app#1': {
      state: 'OPEN',
      title: 'One',
      createdAt: ago(300),
      headRefOid: 'A',
      author: face('ana'),
      reviews: { nodes: [{ author: face('rui'), state: 'APPROVED', submittedAt: ago(30) }] },
    },
    'acme/app#2': { state: 'OPEN', title: 'Two', createdAt: ago(5), headRefOid: 'B', author: face('eva') },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  env: { GITHUB_API: gh.url, FAKEGH_PRS: prs, FAKEGH_VIEWER: 'me' },
};

export default async function (ctx) {
  const out = {};
  const now = Date.now();

  try {
    const [one, two, three] = makeFixture(
      ctx.fixture.dir,
      [
        { title: 'Review the parser', prompt: 'see https://github.com/acme/app/pull/1', at: new Date(now - 60_000) },
        { title: 'Beta', prompt: 'see https://github.com/acme/app/pull/2', at: new Date(now - 120_000) },
        { title: 'Notes', prompt: 'write them down', at: new Date(now - 180_000) },
      ].map(chat => ({ cwd: process.cwd(), reply: 'done', ...chat })),
    ).chats;

    const server = async id => (await ctx.server.api('api/sessions')).body.sessions.find(session => session.id === id);
    const click = selector => ctx.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;
    const mark = `document.querySelector('#shead .sq.pick')`;
    const people = `[...document.querySelectorAll('#lkTop .lke.who')].map(cell => cell.dataset.icon)`;
    const found = `[...document.querySelectorAll('#lkGrid .lke.who')].map(cell => cell.dataset.icon)`;
    const said = `document.querySelector('#lkGrid .lknone')?.textContent || ''`;

    const enter = () =>
      ctx.evaluate(
        `document.querySelector('#lkQ').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
      );

    const open = async id => {
      await ctx.openChat(id);
      await ctx.settle();
      await click('#shead .sq.pick');

      await ctx.waitFor(`document.querySelectorAll('#lkGrid section').length === 9`, {
        what: 'the popover, every emoji in it',
        timeout: 10_000,
      });
    };

    await ctx.waitFor(`['${one.id}', '${two.id}'].every(id => peix.session(id)?.prs[0]?.people?.length)`, {
      what: "the PRs' people",
      timeout: 10_000,
    });

    // 1 · the People row: this chat's PR first, the newest word first, then the other PR's, then the @
    await open(one.id);
    ctx.assert.deepEqual(await ctx.evaluate(people), ['@rui', '@ana', '@eva']);
    ctx.assert.equal(await ctx.evaluate(`document.querySelector('#lkTop .lke.at').textContent`), '@');
    await ctx.settle();
    await ctx.shot('people');

    // 2 · a face picked: the mark, the card, the window's title, kept by the server
    await click('#lkTop .lke[data-icon="@ana"]');
    await ctx.waitFor(`${mark}.matches('.lk.who') && ${mark}.querySelector('img')`, { what: 'the mark is her face' });

    out.worn = await ctx.evaluate(`({
      card: ${card(one.id)}.querySelector('.title .cic.who img')?.alt,
      src: ${card(one.id)}.querySelector('.title .cic.who img')?.src === ${JSON.stringify(gh.user('ana').avatar_url)},
      round: getComputedStyle(${mark}.querySelector('img')).borderRadius,
      pressed: document.querySelector('#lkTop .lke[data-icon="@ana"]').getAttribute('aria-pressed'),
      mark: ${mark}.getAttribute('aria-label'),
      open: document.querySelector('#lookPop').open,
    })`);

    ctx.assert.equal(out.worn.card, 'ana');
    ctx.assert.ok(out.worn.src, 'the face GitHub gave');
    ctx.assert.equal(out.worn.round, '50%');
    ctx.assert.equal(out.worn.pressed, 'true');
    ctx.assert.match(out.worn.mark, /@ana/);
    ctx.assert.equal(out.worn.open, true, 'the popover stays');

    await waitFor(async () => (await server(one.id)).icon === '@ana', { what: 'kept by the server' });

    // the card is no taller for it: the face fits the title's line
    const high = id => ctx.evaluate(`${card(id)}.querySelector('.title').getBoundingClientRect().height`);

    ctx.assert.equal(await high(one.id), await high(two.id));

    // 3 · a search: a person by the start of their login beside the emoji, ⏎ the first
    await ctx.fill('#lkQ', 'ev');
    ctx.assert.deepEqual(await ctx.evaluate(found), ['@eva']);

    ctx.assert.ok(
      await ctx.evaluate(`document.querySelectorAll('#lkGrid .lke:not(.who)').length > 0`),
      'and the emoji',
    );

    await ctx.shot('search');
    await enter();
    await waitFor(async () => (await server(one.id)).icon === '@eva', { what: 'the first found' });

    // 4 · the @ puts one in the search: everyone, then whom GitHub finds by name in the repo
    await ctx.fill('#lkQ', '');
    await click('#lkTop .lke.at');

    ctx.assert.deepEqual(await ctx.evaluate(`[document.querySelector('#lkQ').value, document.activeElement.id]`), [
      '@',
      'lkQ',
    ]);

    ctx.assert.deepEqual(await ctx.evaluate(found), ['@eva', '@rui', '@ana']);

    ctx.assert.equal(
      await ctx.evaluate(
        `(() => { for (let press = 0; press < 2; press++) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); return document.activeElement.dataset.icon; })()`,
      ),
      '@rui',
      '↓ into the list, then one down',
    );

    await ctx.settle();
    await ctx.shot('everyone');
    await ctx.fill('#lkQ', '@joão');
    await ctx.waitFor(`${found}.join() === '@joao-reis'`, { what: 'GitHub’s, by name' });

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#lkGrid .lke.who').getAttribute('aria-label')`),
      'João Reis (@joao-reis)',
    );

    await ctx.settle();
    await ctx.shot('found');

    // … nobody, said; and a login typed whole, someone in none of the repos
    await ctx.fill('#lkQ', '@nobody-here');
    await ctx.waitFor(`${said}.startsWith('Nobody called “nobody-here”')`, { what: 'nobody, said' });
    await ctx.fill('#lkQ', '@zoe');
    await ctx.waitFor(`${found}.join() === '@zoe'`, { what: 'a login typed whole' });
    await enter();
    await ctx.waitFor(`${mark}.querySelector('img')?.alt === 'zoe'`, { what: 'the mark is their face' });
    await waitFor(async () => (await server(one.id)).icon === '@zoe', { what: 'kept by the server' });

    // 5 · on a chat with no PR: the face the other wears first, and no face among Recent
    await ctx.evaluate(
      `document.querySelector('#lkQ').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`,
    );

    await open(three.id);
    ctx.assert.equal((await ctx.evaluate(people))[0], '@zoe');

    // the title's own row comes from the server, after the popover: waited for, or the rows are read before or after it
    await ctx.waitFor(
      `[...document.querySelectorAll('#lkTop .lkl')].map(label => label.textContent).join() === 'For this title,People'`,
      { what: "the title's row and People, no Recent: only faces were picked" },
    );

    // 6 · an emoji takes a face's place, the face gone with it
    await click('#lkTop .lke[data-icon="@zoe"]');
    await ctx.waitFor(`${mark}.querySelector('img')`, { what: 'a face here too' });
    await ctx.fill('#lkQ', '🧪');
    await ctx.waitFor(`${mark}.textContent === '🧪' && !${mark}.querySelector('img')`, { what: 'the emoji instead' });

    await waitFor(
      async () => {
        const look = await server(three.id);

        return look.icon === '🧪' && !look.face;
      },
      { what: 'the face let go by the server' },
    );

    await ctx.evaluate(`document.querySelector('#lookPop').close()`);
    await ctx.settle();
    await ctx.shot('list');
    return out;
  } finally {
    await gh.close();
  }
}
