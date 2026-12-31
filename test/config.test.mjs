// The setup (2026-09-28): the folders of repos and their orgs, ⌥⌘O's project, a short name and a colour per project —
// what had been written into the server and the page for one Mac. Checked here: the defaults, what a PUT is refused,
// that a PUT replaces only the keys it gives, that the roots feed the folder listing and the clone, and that it all
// survives a restart — in a file of its own (CONFIG_FILE): read at boot and again after a hand edit, never written over
// while it does not parse; and the first run, which asks where the repos live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFixture } from '../scripts/fixture.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const put = (srv, body) =>
  srv.api('api/config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test(
  'the setup: defaults, refusals, partial PUTs, the roots behind the folders and the clone, a restart',
  { timeout: 60_000 },
  async () => {
    // A home of its own, so `~/…` can be checked without touching the real one.
    const home = realpathSync(tmpDir('peix-home-'));

    for (const folder of ['code/acme/api', 'code/acme/web', 'code/other/tool', 'loose']) {
      mkdirSync(join(home, folder), { recursive: true });
    }

    const srv = await startTestServer({ env: { HOME: home } });

    try {
      const first = await srv.api('api/config');

      assert.deepEqual(
        first.body,
        {
          roots: [{ dir: join(srv.dir, 'org'), org: '' }],
          quick: null,
          projects: {},
          jira: null,
          chat: null,
          lunch: null,
          colors: null,
          icon: 'thinking',
          loops: null, // never named: the recipes' (2026-12-14)
          loopRules: { paused: false, usageLine: 85, quiet: { from: '22:00', to: '08:00' }, perDay: 20 },
          auto: {
            looks: { on: false, only: '', words: 'check again', perDay: 40 },
            pickup: { on: true },
            early: { on: false, since: '', effort: 'xhigh', perDay: 10 },
            paste: { pr: 'review', slack: 'check, and draft a reply' },
            always: [],
          },
          slack: null,
          fish: { prs: true, back: true }, // on till you turn it off
          prs: null,
          file: join(srv.dir, 'config.json'),
          error: null,
          ask: false,
        },
        "nothing set: the environment's root (the test server's ORG_DIR), no org, no ⌥⌘O, no names — beside the test's own state file, and nothing to ask",
      );

      for (const [body, why] of [
        [{ roots: [{ dir: 'relative/path', org: '' }] }, 'a path that is not one'],
        [{ roots: [{ dir: join(home, 'nope'), org: '' }] }, 'a folder that is not there'],
        [{ roots: [{ dir: '~/code/acme', org: 'not an org!' }] }, 'an org GitHub would not have'],
        [{ roots: 'x' }, 'roots that are not a list'],
        [{ quick: 'a/b' }, 'a path for ⌥⌘O'],
        [{ projects: { api: { abbr: 'TOOLONG' } } }, 'a short name over six letters'],
        [{ projects: { api: { color: 'red' } } }, 'a colour that is not #rrggbb'],
      ]) {
        assert.equal((await put(srv, body)).status, 400, `refused: ${why}`);
      }

      // a path that is taken is said to be a file: the welcome offers to make only what is not there
      const taken = await put(srv, { roots: [{ dir: fileURLToPath(import.meta.url), org: '' }] });

      assert.match(taken.body.error, /is a file, not a folder$/);

      const set = await put(srv, {
        roots: [
          { dir: '~/code/acme/', org: 'acme' },
          { dir: join(home, 'code', 'other'), org: '' },
          { dir: '~/code/acme', org: 'dup' },
        ],
        quick: 'api',
        projects: { api: { abbr: 'API', color: '#AABBCC' }, web: { abbr: '', color: '' } },
      });

      assert.equal(set.status, 200);

      assert.deepEqual(
        { ...set.body.config, file: undefined, error: undefined, ask: undefined },
        {
          roots: [
            { dir: join(home, 'code', 'acme'), org: 'acme' },
            { dir: join(home, 'code', 'other'), org: '' },
          ],
          quick: 'api',
          projects: { api: { abbr: 'API', color: '#aabbcc' } },
          jira: null,
          chat: null,
          lunch: null,
          colors: null,
          icon: 'thinking',
          loops: null,
          loopRules: { paused: false, usageLine: 85, quiet: { from: '22:00', to: '08:00' }, perDay: 20 },
          auto: {
            looks: { on: false, only: '', words: 'check again', perDay: 40 },
            pickup: { on: true },
            early: { on: false, since: '', effort: 'xhigh', perDay: 10 },
            paste: { pr: 'review', slack: 'check, and draft a reply' },
            always: [],
          },
          slack: null,
          fish: { prs: true, back: true }, // on till you turn it off
          prs: null,
          file: undefined,
          error: undefined,
          ask: undefined,
        },
        '~ expanded, the trailing slash and the second spelling of a root gone, a colour lowercased, an empty project dropped',
      );

      const partial = await put(srv, { quick: null });

      assert.equal(partial.body.config.quick, null);
      assert.equal(partial.body.config.roots.length, 2, 'a PUT of one key leaves the others');

      const folders = await srv.api('api/folders');

      assert.deepEqual(
        folders.body.folders.map(folder => [folder.name, folder.org]),
        [
          ['api', 'acme'],
          ['web', 'acme'],
          ['tool', ''],
        ],
        "every root's folders, a root at a time, each with its root's org",
      );

      const here = await srv.post('api/clone', { name: 'api' });

      assert.deepEqual(
        here.body,
        { cwd: join(home, 'code', 'acme', 'api'), cloned: false },
        'one root has an org: the clone needs no root named',
      );

      assert.equal(
        (await srv.post('api/clone', { name: 'api', root: join(home, 'code', 'other') })).status,
        400,
        'a root without an org clones nothing',
      );

      await put(srv, {
        roots: [
          { dir: '~/code/acme', org: 'acme' },
          { dir: '~/code/other', org: 'other' },
        ],
      });

      assert.equal(
        (await srv.post('api/clone', { name: 'tool' })).status,
        400,
        'two roots with an org: which one has to be said',
      );

      assert.deepEqual((await srv.post('api/clone', { name: 'tool', root: join(home, 'code', 'other') })).body, {
        cwd: join(home, 'code', 'other', 'tool'),
        cloned: false,
      });

      const saved = JSON.parse(readFileSync(join(srv.dir, 'config.json'), 'utf8'));

      assert.deepEqual(
        saved,
        {
          roots: [
            { dir: '~/code/acme', org: 'acme' },
            { dir: '~/code/other', org: 'other' },
          ],
          quick: null,
          projects: { api: { abbr: 'API', color: '#aabbcc' } },
        },
        'kept in the config file, a folder under the home as ~/…',
      );

      assert.ok(
        !existsSync(join(srv.dir, 'state.json')) ||
          !('config' in JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8'))),
        'and not in the state file',
      );

      await srv.restart();
      const after = await srv.api('api/config');

      assert.deepEqual(
        after.body.roots.map(root => root.org),
        ['acme', 'other'],
        'and read back after a restart',
      );

      assert.equal(after.body.projects.api.abbr, 'API');
    } finally {
      await srv.stop();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

test(
  'the config file: read at boot, read back after a hand edit, never written over while it does not parse',
  { timeout: 60_000 },
  async () => {
    const home = realpathSync(tmpDir('peix-home-'));

    for (const folder of ['code/acme/api', 'code/beta']) mkdirSync(join(home, folder), { recursive: true });
    const dir = tmpDir('peix-');
    const file = join(dir, 'config.json');

    writeFileSync(file, JSON.stringify({ roots: [{ dir: '~/code/acme', org: 'acme' }], quick: 'api' }));
    const srv = await startTestServer({ dir, env: { HOME: home } });

    try {
      const booted = (await srv.api('api/config')).body;

      assert.equal(booted.quick, 'api', 'the file, read at boot');
      assert.deepEqual(booted.roots, [{ dir: join(home, 'code', 'acme'), org: 'acme' }], '~ read as the home');

      // a hand edit reaches the board without a restart
      writeFileSync(file, JSON.stringify({ roots: [{ dir: '~/code/beta', org: '' }], quick: 'beta' }, null, 2));

      const edited = await waitFor(
        async () => {
          const config = (await srv.api('api/config')).body;

          return config.quick === 'beta' && config;
        },
        { what: 'the hand edit, read back', timeout: 8000 },
      );

      assert.deepEqual(edited.roots, [{ dir: join(home, 'code', 'beta'), org: '' }], '~ read as the home');

      // a file that does not parse: said, the board keeps what it had, and a PUT does not write over it
      writeFileSync(file, '{ "roots": [ oops');

      const broken = await waitFor(
        async () => {
          const config = (await srv.api('api/config')).body;

          return config.error && config;
        },
        { what: 'the parse error, said', timeout: 8000 },
      );

      assert.match(broken.error, /does not parse/);
      assert.equal(broken.quick, 'beta', 'the setup as it was before the file broke');
      assert.equal(broken.ask, false, 'and no welcome over a file that is there');
      assert.equal((await put(srv, { quick: 'api' })).status, 409, 'refused while the file does not read');
      assert.equal(readFileSync(file, 'utf8'), '{ "roots": [ oops', 'the file untouched');
      writeFileSync(file, JSON.stringify({ quick: 'api' }));

      await waitFor(
        async () => {
          const config = (await srv.api('api/config')).body;

          return config.error === null && config.quick === 'api';
        },
        { what: 'the fixed file, read', timeout: 8000 },
      );

      // …nor one that breaks while a PUT's body is on its way (2026-11-27): read at its start, written at its end
      const { request } = await import('node:http');

      const slow = await new Promise((res, rej) => {
        const rq = request(
          `${srv.url}api/config`,
          { method: 'PUT', headers: { 'content-type': 'application/json', 'x-peix-key': srv.key } },
          response => {
            let body = '';

            response.on('data', chunk => (body += chunk));
            response.on('end', () => res({ status: response.statusCode, body: JSON.parse(body || '{}') }));
          },
        );

        rq.on('error', rej);
        rq.write('{"quick": ');

        setTimeout(() => {
          writeFileSync(file, '{ "quick": [ oops');
          rq.end('"beta"}');
        }, 300);
      });

      assert.equal(slow.status, 500, JSON.stringify(slow.body));
      assert.match(slow.body.error, /not saved.*does not parse/);
      assert.equal(readFileSync(file, 'utf8'), '{ "quick": [ oops', 'the file untouched');
    } finally {
      await srv.stop();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

// A setup broken by hand, then a restart (2026-12-31): the board had nothing of it to keep, and what you had paused ran.
test('a setup that does not parse as the board starts holds what runs by itself, till it reads', async () => {
  const file = join(tmpDir('peix-setup-'), 'config.json');
  const yours = { quick: 'api', loopRules: { paused: false, perDay: 3 } };

  writeFileSync(file, '{ "loopRules": { "paused": true }, oops');
  const srv = await startTestServer({ env: { CONFIG_FILE: file } });
  const config = async () => (await srv.api('api/config')).body;
  const rules = async () => (await srv.api('api/loops')).body.rules;

  try {
    const { error, unread } = await config();

    assert.match(error, /does not parse/);
    assert.equal(unread, true);
    assert.equal((await rules()).paused, true);

    const resumed = await srv.api('api/loops/rules', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paused: false }),
    });

    assert.equal(resumed.status, 409, 'nothing is written over it');
    writeFileSync(file, JSON.stringify(yours));
    await waitFor(async () => !(await config()).error, { what: 'the file mended' });
    assert.equal((await config()).unread, undefined);
    assert.deepEqual([(await rules()).paused, (await rules()).perDay], [false, 3]);

    // broken while it runs, the board has yours to keep
    writeFileSync(file, '{ oops');
    await waitFor(async () => (await config()).error, { what: 'the file broken again' });
    assert.deepEqual([(await config()).unread, (await rules()).paused], [undefined, false]);
  } finally {
    await srv.stop();
  }
});

// A save is the file as it stood with the board's keys put in (2026-10-14): a key the board does not know — a note, a
// newer board's — was dropped by every save from the Setup; and it is written beside the file's real path and renamed
// over it, where a write in place cut short left half a file — a symlink into a dotfiles repo staying one either way.
test(
  'a Setup save keeps the keys it does not know and a dotfiles symlink, and leaves no half file',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-');
    const dots = join(dir, 'dotfiles');
    const target = join(dots, 'peixairada.json');
    const link = join(dir, 'config.json');

    mkdirSync(dots);

    writeFileSync(
      target,
      JSON.stringify(
        {
          '//': 'roots are set on the other Mac',
          quick: 'old',
          projects: { widgets: { abbr: 'WG' } },
          editorHints: { zed: true },
        },
        null,
        2,
      ),
    );

    chmodSync(target, 0o600);
    symlinkSync(target, link);
    const srv = await startTestServer({ dir });

    try {
      assert.equal((await put(srv, { quick: 'new' })).status, 200);
      assert.ok(lstatSync(link).isSymbolicLink(), 'the link stays a link');

      assert.deepEqual(
        JSON.parse(readFileSync(target, 'utf8')),
        {
          '//': 'roots are set on the other Mac',
          quick: 'new',
          projects: { widgets: { abbr: 'WG' } },
          editorHints: { zed: true },
        },
        "the target written: the board's key, the others as they were, in their order",
      );

      assert.deepEqual(
        Object.keys(JSON.parse(readFileSync(target, 'utf8'))),
        ['//', 'quick', 'projects', 'editorHints'],
        'in their order',
      );

      assert.equal(statSync(target).mode & 0o777, 0o600, 'its mode kept');

      assert.deepEqual(
        readdirSync(dots).filter(name => name.endsWith('.tmp')),
        [],
        'nothing left beside it',
      );

      assert.equal((await srv.api('api/config')).body.quick, 'new');
    } finally {
      await srv.stop();
    }
  },
);

test(
  'what the board does not take of the file stays in it through a save, and is said',
  { timeout: 60_000 },
  async () => {
    const dir = tmpDir('peix-');
    const file = join(dir, 'config.json');
    const code = realpathSync(tmpDir('peix-code-'));
    const read = () => JSON.parse(readFileSync(file, 'utf8'));
    const loop = { when: { cron: '0 9 * * 1' }, do: 'shell', cmd: 'echo hi', cwd: code };

    const hand = {
      roots: [
        { dir: code, org: 'acme' },
        { dir: code, org: 'not an org!' },
      ],
      projects: { widgets: { color: '#0a7' }, api: { color: '#112233', note: 'mine' } },
      loops: [
        { name: 'Good', ...loop },
        { name: 'Typo', ...loop, when: { cron: '0 9 * *' } },
      ],
      colors: { accent: 'red' },
      auto: {
        always: [
          { what: 'push', where: 'acme/widgets', hold: 90 },
          { what: 'dance', where: 'acme/widgets' },
        ],
      },
    };

    writeFileSync(file, JSON.stringify(hand));
    const srv = await startTestServer({ dir, env: { CONFIG_FILE: file } });

    try {
      const { body } = await srv.api('api/config');

      assert.deepEqual(
        body.refused.map(one => one.key),
        ['roots', 'projects', 'loops', 'colors', 'auto'],
      );

      assert.match(body.refused[2].why, /^Typo: /);
      assert.match(readFileSync(join(dir, 'server.log'), 'utf8'), /config\.json: loops, not taken — Typo: /);

      // a key of its own changed: the others stand as they were written
      assert.equal((await put(srv, { quick: 'api' })).status, 200);
      assert.deepEqual(read(), { ...hand, quick: 'api' });

      // a list changed: what of it was not taken goes on being there
      assert.equal((await put(srv, { projects: { web: { abbr: 'WEB' } } })).status, 200);
      assert.deepEqual(read().projects, { web: { abbr: 'WEB' }, widgets: { color: '#0a7' } });

      const { loops } = (await srv.api('api/config')).body;

      assert.equal((await put(srv, { loops: [{ ...loops[0], name: 'Better' }] })).status, 200);

      assert.deepEqual(
        read().loops.map(one => one.name),
        ['Better', 'Typo'],
      );

      assert.equal((await put(srv, { auto: { always: [] } })).status, 200);
      assert.deepEqual(read().auto.always, [hand.auto.always[1]]);
      assert.deepEqual(read().roots, hand.roots);

      // put right by hand: nothing is said of it, and it is the board's to change
      writeFileSync(file, JSON.stringify({ ...read(), colors: { accent: '#336699' }, projects: { widgets: {} } }));

      const said = await waitFor(
        async () => {
          const { refused = [], colors } = (await srv.api('api/config')).body;

          return colors && refused.map(one => one.key).join();
        },
        { what: 'the file read again' },
      );

      assert.equal(said, 'roots,loops,auto');
      assert.equal((await put(srv, { colors: null })).status, 200);
      assert.equal(read().colors, null);
    } finally {
      await srv.stop();
    }
  },
);

test(
  'the first run: asked until answered, the guesses from the chats, a folder made on request',
  { timeout: 60_000 },
  async () => {
    const home = realpathSync(tmpDir('peix-home-'));

    const repo = (path, origin) => {
      mkdirSync(join(home, path, '.git'), { recursive: true });

      if (origin) {
        writeFileSync(
          join(home, path, '.git', 'config'),
          `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${origin}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
        );
      }
    };

    repo('work/api', 'git@github.com:acme/api.git');
    repo('work/web', 'https://github.com/acme/web');
    repo('work/fork', 'git@github.com-personal:someone/fork.git');
    repo('work/plain');
    repo('code/toy', 'git@github.com:me/toy.git');
    repo('code/game', 'git@github.com:me/game.git');
    repo('Downloads/once/thing');
    mkdirSync(join(home, 'work', 'api', 'apps', 'server'), { recursive: true });
    mkdirSync(join(home, 'work', 'api', '.claude', 'worktrees', 'wt'), { recursive: true });

    writeFileSync(
      join(home, 'work', 'api', '.claude', 'worktrees', 'wt', '.git'),
      'gitdir: ../../../.git/worktrees/wt\n',
    );

    const fx = makeFixture(join(home, '.claude'), [
      { cwd: join(home, 'work', 'api', 'apps', 'server'), prompt: 'a', reply: 'b' },
      { cwd: join(home, 'work', 'api', '.claude', 'worktrees', 'wt'), prompt: 'c', reply: 'd' },
      { cwd: join(home, 'work', 'web'), prompt: 'e', reply: 'f' },
      { cwd: home, prompt: 'g', reply: 'h' },
      { cwd: join(home, 'Downloads', 'once', 'thing'), prompt: 'i', reply: 'j' },
    ]);

    const srv = await startTestServer({ claudeDir: fx.dir, env: { HOME: home, ORG_DIR: '', ORG: '' } });

    try {
      const fresh = (await srv.api('api/config')).body;

      assert.deepEqual([fresh.roots, fresh.ask], [[], true], 'no roots set and none in the environment: ask');
      assert.equal(existsSync(join(srv.dir, 'config.json')), false, 'nothing written before an answer');

      const sug = (await srv.api('api/config/suggest')).body.roots;

      assert.deepEqual(
        sug.map(root => [root.dir, root.org, root.chats, root.repos]),
        [
          [join(home, 'work'), 'acme', 2, 4],
          [join(home, 'code'), 'me', 0, 2],
        ],
        "the folder the chats ran in first — a subfolder and a worktree count as their repo, the home never — then a usual name that holds checkouts; each with its commonest origin's account; one chat in a lone checkout is no folder of repos",
      );

      assert.equal(
        (await put(srv, { roots: [{ dir: '~/fresh/place', org: '' }] })).status,
        400,
        'a folder not there is refused',
      );

      assert.equal(
        (await put(srv, { roots: [{ dir: '/elsewhere/place', org: '' }], create: true })).status,
        400,
        'and made only under the home',
      );

      // made only once the whole PUT holds, and never in Claude Code's folder (2026-11-27)
      assert.equal(
        (await put(srv, { roots: [{ dir: '~/never/made', org: 'not an org' }], create: true })).status,
        400,
        'a PUT refused',
      );

      assert.equal(existsSync(join(home, 'never')), false, '…makes nothing');
      const inClaude = await put(srv, { roots: [{ dir: '~/.claude/x', org: '' }], create: true });

      assert.equal(inClaude.status, 400);
      assert.match(inClaude.body.error, /Claude Code's own folder/);
      assert.equal(existsSync(join(home, '.claude', 'x')), false, "nothing made in Claude Code's folder");
      const made = await put(srv, { roots: [{ dir: '~/fresh/place', org: 'acme' }], create: true });

      assert.equal(made.status, 200);

      assert.deepEqual(
        [made.body.config.roots, made.body.config.ask],
        [[{ dir: join(home, 'fresh', 'place'), org: 'acme' }], false],
        'made, set, and asked no more',
      );

      const skipped = await put(srv, { roots: [] });

      assert.deepEqual(
        [skipped.body.config.roots, skipped.body.config.ask],
        [[], false],
        'no folder at all is an answer too',
      );

      await srv.restart();
      assert.equal((await srv.api('api/config')).body.ask, false, 'and it lasts');
    } finally {
      await srv.stop();
      rmSync(home, { recursive: true, force: true });
    }
  },
);
