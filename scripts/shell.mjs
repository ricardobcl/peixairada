#!/usr/bin/env node
// The real shell, driven (2026-11-04): what no scenario can reach. A scenario is the page in Chrome with a fake bridge,
// so it can say what the page asks for, in the page's own coordinates; whether the app's window, its overlay and its web
// views agree with that is the shell's, and only a look at the window can say.
//   npm run shell                   every check in scripts/shell-checks/
//   npm run shell -- pane-place     the ones named
//   npm run shell -- --shots <dir>  where the window's pictures go ($TMPDIR/peixairada-shots by default)
//   npm run shell -- --src <dir>    another copy of mac/Sources, to see a check fail on the bug it is for
//   npm run shell -- --space        macOS's own full screen: the app comes forward and takes a Space for some seconds, so
//                                   only when asked, and it is all this runs
// mac/Sources itself is compiled with scripts/shell-probe.swift beside it, -D PEIX_PROBE, into the cache, and
// run on a throwaway server and a fixture, its home a temp folder (CFFIXED_USER_HOME: the key, the logs, no launchd agent
// to find) — out of the way of the app in use: never in front, one pixel on the screen (scripts/shell-probe.swift).
// A check is an ES module: `export const meta = {}` and `export default async function (ctx) { … return result }`; `ctx`
// is listed below; `meta.stranger` points the shell at a port held by something that is not the board (2026-11-06), what it
// was asked in `ctx.stranger.asked`; `meta.front(server)` makes one that stands before the board's own (2026-12-26); `meta.fake` runs the drawers' claude as the scenarios' fake (2026-12-13); `meta.args`, what the app is opened with. Exit 0 all passed, 1 one failed, 3 could not be run (the screen locked or asleep: WebKit runs no frames).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture } from './fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'peix-shell';

const argv = process.argv.slice(2);

const opt = name => {
  const index = argv.indexOf(name);

  return index < 0 ? null : argv.splice(index, 2)[1];
};

const flag = name => {
  const index = argv.indexOf(name);

  if (index < 0) return false;
  argv.splice(index, 1);
  return true;
};

const shots = opt('--shots') || join(tmpdir(), 'peixairada-shots');
const srcAsked = opt('--src');
const space = flag('--space');
const named = argv.filter(arg => !arg.startsWith('--'));

const DRIVE = join(ROOT, 'scripts/shell-probe.swift');
const SRC = srcAsked ? resolve(srcAsked) : join(ROOT, 'mac/Sources');

// the app's files (2026-11-25: main.swift alone before), in C's order: the one scripts/check.sh hashes them in
const SOURCES = existsSync(join(SRC, 'main.swift'))
  ? readdirSync(SRC)
      .filter(file => file.endsWith('.swift'))
      .sort()
      .map(file => join(SRC, file))
  : [];

// what a program that draws a picture in the window says (2026-12-23), build.sh's flag too; an older copy has none
const HEADER = [join(SRC, 'Surface.h')].filter(existsSync);

if (!SOURCES.length) {
  console.error(
    "--src wants a folder of the app's sources, main.swift among them: swiftc takes top-level code from no other file",
  );

  process.exit(2);
}

if (process.platform !== 'darwin') {
  console.error("the shell is a Mac's");
  process.exit(2);
}

mkdirSync(shots, { recursive: true });
let nm = ROOT;

while (!existsSync(join(nm, 'node_modules')) && dirname(nm) !== nm) nm = dirname(nm);
const CACHE = join(nm, 'node_modules/.cache/peixairada');

const sourceHash = () => {
  const hash = createHash('sha256');

  for (const file of [...SOURCES, ...HEADER, DRIVE]) hash.update(readFileSync(file));
  return hash.digest('hex');
};

/** Compiled once per what it is compiled from, whichever worktree asks: flags as build.sh's but -O, which only takes longer. */
function compile() {
  const hash = sourceHash();
  const dir = join(CACHE, 'shell', hash.slice(0, 16));
  const bin = join(dir, NAME);

  if (existsSync(bin)) return bin;
  const min = /^MIN_OS=(.*)$/m.exec(readFileSync(join(ROOT, 'mac/build.sh'), 'utf8'))?.[1] || '13.0';
  const arch = spawnSync('uname', ['-m'], { encoding: 'utf8' }).stdout.trim();

  mkdirSync(dir, { recursive: true });
  console.error(`› compiling ${SRC === join(ROOT, 'mac/Sources') ? 'mac/Sources' : SRC} with the probe`);
  const made = join(dir, `${NAME}.${process.pid}`);

  const compiled = spawnSync(
    'swiftc',
    [
      '-swift-version',
      '5',
      '-wmo',
      ...HEADER.flatMap(file => ['-import-objc-header', file, '-lbsm']),
      '-D',
      'PEIX_PROBE',
      '-target',
      `${arch}-apple-macosx${min}`,
      ...SOURCES,
      DRIVE,
      '-o',
      made,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' },
  );

  if (compiled.status !== 0) {
    console.error(compiled.stderr);
    process.exit(compiled.status ?? 1);
  }

  renameSync(made, bin);

  for (const old of readdirSync(join(CACHE, 'shell'))) {
    if (old !== hash.slice(0, 16)) {
      const oldDir = join(CACHE, 'shell', old);

      if (Date.now() - statSync(oldDir).mtimeMs > 86_400_000) rmSync(oldDir, { recursive: true, force: true });
    }
  }

  return bin;
}

/** Its defaults are the one thing the fake home does not move: the process's name's, in the real ~/Library/Preferences. */
const wipeDefaults = () => {
  spawnSync('defaults', ['delete', NAME], { stdio: 'ignore' });
  rmSync(join(homedir(), 'Library/Preferences', `${NAME}.plist`), { force: true });
};

/** Pages of one colour, for a check to read off the window. */
function pagesServer() {
  const srv = createServer((req, res) => {
    const hex = /^\/solid\/([0-9a-f]{6})/.exec(req.url)?.[1];

    if (!hex) {
      res.writeHead(404);
      return res.end();
    }

    res.writeHead(200, { 'content-type': 'text/html' });

    res.end(
      `<!doctype html><title>${hex}</title><style>html, body { height: 100%; margin: 0; background: #${hex}; }</style>`,
    );
  });

  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

/** What holds the port in the board's place (2026-11-06, `meta.stranger`): it answers every ask, the probe's with no
 *  proof, and keeps what it was asked and with which key. */
function strangerServer() {
  const asked = [];

  const srv = createServer((req, res) => {
    asked.push({ url: req.url, key: req.headers['x-peix-key'] || null, nonce: req.headers['x-peix-nonce'] || null });

    if (req.url.startsWith('/api/alive')) {
      res.writeHead(204);
      return res.end();
    }

    res.writeHead(200, { 'content-type': req.url.startsWith('/api/') ? 'application/json' : 'text/html' });
    res.end(req.url.startsWith('/api/') ? '{}' : '<!doctype html><title>not the board</title>a stranger');
  });

  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(Object.assign(srv, { asked }))));
}

/** The shell as a process: a line of JSON each way. */
function startShell(bin, { port, home, space: inSpace, args = ['-peixairada.fill', 'NO'] }) {
  const child = spawn(bin, [...args, ...(inSpace ? [] : ['-peixairada.space', 'NO'])], {
    env: {
      ...process.env,
      PEIXAIRADA_PORT: String(port),
      CFFIXED_USER_HOME: home,
      ...(inSpace ? { PEIX_PROBE_SPACE: '1' } : {}),
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let seq = 0;
  let err = '';
  let ready;
  let failed;

  const waiting = new Map();

  const up = new Promise((res, rej) => {
    ready = res;
    failed = rej;
  });

  child.stderr.on('data', chunk => {
    err = (err + chunk).slice(-4000);
  });

  child.stdin.on('error', () => {});

  child.on('exit', (code, sig) => {
    const error = new Error(`the shell ended (${code ?? sig})${err ? `:\n${err}` : ''}`);

    failed(error);
    for (const waiter of waiting.values()) waiter.rej(error);
    waiting.clear();
  });

  createInterface({ input: child.stdout }).on('line', line => {
    let message;

    try {
      message = JSON.parse(line);
    } catch {
      return;
    }

    if (message.ready) return ready(message);
    const waiter = waiting.get(message.id);

    if (!waiter) return;
    waiting.delete(message.id);
    clearTimeout(waiter.t);
    if (message.ok) waiter.res(message.value);
    else waiter.rej(new Error(`${waiter.what}: ${message.error}`));
  });

  const ask = (what, fields = {}, ms = 20_000) =>
    new Promise((res, rej) => {
      const id = ++seq;

      const timer = setTimeout(() => {
        waiting.delete(id);
        rej(new Error(`no answer from the shell in ${ms} ms to ${what}`));
      }, ms);

      waiting.set(id, { res, rej, t: timer, what });
      child.stdin.write(`${JSON.stringify({ id, do: what, ...fields })}\n`);
    });

  return {
    up,
    ask,
    child,
    stop: () => {
      try {
        child.stdin.end();
      } catch {
        // the shell ended already: the kill below is for one that did not
      }

      setTimeout(() => {
        if (child.exitCode === null) child.kill('SIGKILL');
      }, 1500).unref();
    },
  };
}

// What a scenario's page starts from (lib/cdp.mjs): the tour taken, the timeline seen, and every page in the board, so
// none goes to the browser of the Mac this runs on; and the fill's word on the way in said, a pill over the strip.
const PREFS = {
  toured: true,
  tvSeen: true,
  newsSeen: ['space', 'panes'],
  lanesShut: [],
  skinFollow: true,
  cards: 'large',
  pagesOut: false,
  fillHints: 99,
};

async function runCheck(file, bin) {
  const name = basename(file, '.mjs');
  const mod = await import(pathToFileURL(file).href);
  const meta = mod.meta || {};

  const log = (...args) => console.error(`[${name}]`, ...args);
  const home = tmpDir('peix-home-');
  const cleanups = [];

  const repos = realpathSync(tmpDir('peix-repo-'));
  const cwdA = join(repos, 'repo-a');

  mkdirSync(cwdA);
  const fixture = defaultFixture(tmpDir('peix-fixture-'), { cwdA, cwdB: realpathSync(tmpdir()) });
  const server = await startTestServer({ claudeDir: fixture.dir, env: meta.env || {}, fake: !!meta.fake });

  cleanups.push(() => server.stop());
  const pages = await pagesServer();

  cleanups.push(() => pages.close());
  const stranger = meta.stranger ? await strangerServer() : (await meta.front?.(server)) || null;

  if (stranger) cleanups.push(() => stranger.close());

  for (const folder of ['Library/Application Support/peixAIrada', 'Library/Logs']) {
    mkdirSync(join(home, folder), { recursive: true });
  }

  writeFileSync(join(home, 'Library/Application Support/peixAIrada/key'), server.key);
  wipeDefaults();

  const shell = startShell(bin, {
    port: stranger ? stranger.address().port : server.port,
    home,
    space: !!meta.space,
    args: meta.args,
  });

  cleanups.push(() => shell.stop());

  const appLog = () => {
    try {
      return readFileSync(join(home, 'Library/Logs/peixairada-app.log'), 'utf8');
    } catch {
      return '';
    }
  };

  try {
    const hello = await shell.up;

    if (hello.unseen) return { name, skipped: hello.unseen };

    const ctx = {
      name,
      log,
      assert,
      fixture,
      server,
      stranger,
      appLog,
      ask: shell.ask,
      home,
      shots,
      aside: !meta.space,
      /** A body of script on the board, what it returns (JSON). */
      js: code => shell.ask('js', { code }).then(answer => JSON.parse(answer)),
      /** …on a page in the pane, by its key. */
      page: (key, code) => shell.ask('page', { key, code }).then(answer => JSON.parse(answer)),
      /** The window as the shell has it: size, style, fill, the overlay's top, each pane view's place. */
      win: () => shell.ask('window'),
      until: (code, what = code, timeout = 15_000) =>
        waitFor(() => ctx.js(`return ${code}`), { what, timeout, every: 100 }),
      /** A key as the forwarder hands it to the page. */
      key: (code, mods = 'altcmd') => ctx.js(`return window.peixKey(${JSON.stringify(code)}, ${JSON.stringify(mods)})`),
      /** The address of a page of one colour. */
      solid: hex => `http://127.0.0.1:${pages.address().port}/solid/${hex}`,
      /** The board up, from what a scenario's page starts from. */
      board: async (prefs = {}) => {
        await ctx.until(`!!window.peix && peix.state().snapshots > 0`, "the board in the shell's web view", 30_000);

        // written again as the page goes: the old page runs on until the reload commits, and a save of its own meanwhile
        // (the release notes heard, a drawer's fit) put its prefs back over these
        await ctx.js(
          `window.__before = true; const put = () => localStorage.setItem('peixairada-prefs', ${JSON.stringify(JSON.stringify({ ...PREFS, ...prefs }))}); put(); addEventListener('pagehide', put); setTimeout(() => location.reload(), 0); return true`,
        );

        await ctx.until(
          `!window.__before && !!window.peix && peix.state().snapshots > 0`,
          'the board again, with its prefs',
          30_000,
        );

        assert.equal(
          await ctx.js(`return JSON.parse(localStorage.getItem('peixairada-prefs')).pagesOut`),
          false,
          "every page in the board: none goes to this Mac's browser",
        );
      },
      openChat: async id => {
        await ctx.js(`location.hash = ${JSON.stringify(id)}; return true`);

        await ctx.until(
          `peix.state().current === ${JSON.stringify(id)} && document.querySelector('#log')?.dataset.sid === ${JSON.stringify(id)}`,
          'the chat open',
        );
      },
      /** A link in the transcript clicked: the way most pages get here. */
      link: url =>
        ctx.js(
          `const a = document.createElement('a'); a.href = ${JSON.stringify(url)}; a.textContent = 'x'; document.querySelector('#log').append(a); a.click(); a.remove(); return true`,
        ),
      /** The half showing the page at `url`, once one does. */
      halfOf: url =>
        waitFor(
          async () => {
            const halves = await ctx.js(`return peix.state().halves`);
            const half = halves.findIndex(tab => (tab || '').endsWith(url));

            return half < 0 ? null : { g: half, key: halves[half] };
          },
          { what: `a half showing ${url}`, every: 100 },
        ),
      /** ⌃⌘F, and the shell's word that it took. */
      full: async () => {
        const was = await ctx.win();

        await shell.ask('full');

        await waitFor(
          async () => {
            const win = await ctx.win();

            return win.fill !== was.fill || win.full !== was.full ? win : null;
          },
          { what: 'the full screen to change', timeout: 15_000, every: 100 },
        );
      },
      size: (width, height) => shell.ask('size', { w: width, h: height }),
      /** Settings' text size, as its menu picks it. */
      zoom: async level => {
        await ctx.js(
          `const p = document.querySelector('#zoomPick'); p.value = ${JSON.stringify(String(level))}; p.dispatchEvent(new Event('change')); return true`,
        );

        await waitFor(async () => (await ctx.win()).zoom === level, { what: `the zoom at ${level}`, every: 50 });
      },
      /** Nothing finite still moving and no draw to come, as a scenario's ctx.settle(), then a frame for it to reach the window. */
      settle: async () => {
        await ctx.until(
          `!window.peix?.state().rendering && !document.getAnimations().some(a => a.playState === 'running' && a.timeline === document.timeline && a.effect?.getTiming?.().iterations !== Infinity)`,
          'the page to settle',
          4000,
        );

        await ctx.js(`await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return true`);
      },
      /** A picture of the window as WebKit and the window server drew it. */
      shot: async label => {
        const path = join(shots, `shell-${name}-${label}.png`);

        await shell.ask('shot', { path });
        return path;
      },
    };

    const t0 = Date.now();
    const result = await mod.default(ctx);

    log(`passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    return { name, ok: true, result };
  } catch (error) {
    log(`FAILED: ${error.stack || error}`);
    const tail = appLog().split('\n').slice(-12).join('\n');

    if (tail.trim()) log(`the shell's log, its end:\n${tail}`);
    return { name, ok: false, error: error.message };
  } finally {
    for (const cleanup of cleanups.reverse()) {
      try {
        await cleanup();
      } catch (error) {
        log('cleanup:', error.message);
      }
    }

    wipeDefaults();
  }
}

const dir = join(ROOT, 'scripts/shell-checks');

const all = readdirSync(dir)
  .filter(file => file.endsWith('.mjs'))
  .map(file => join(dir, file));

const metas = new Map();

for (const file of all) metas.set(file, (await import(pathToFileURL(file).href)).meta || {});

const chosen = named.length
  ? all.filter(file => named.includes(basename(file, '.mjs')))
  : all.filter(file => !!metas.get(file).space === space);

if (!chosen.length) {
  console.error(`no check named ${named.join(', ')} among ${all.map(file => basename(file, '.mjs')).join(', ')}`);
  process.exit(2);
}

const bin = compile();
const results = [];

for (const file of chosen) results.push(await runCheck(file, bin));

const failed = results.filter(result => result.ok === false);
const skipped = results.filter(result => result.skipped);

for (const result of results) {
  console.log(
    `${result.skipped ? 'NOT RUN' : result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.skipped ? ` — ${result.skipped}` : result.ok ? '' : ` — ${result.error.split('\n')[0]}`}`,
  );
}

// `npm run check` says when the app's sources have moved on from the last time this passed whole (scripts/check.sh)
if (!failed.length && !skipped.length && !named.length && !space && !srcAsked) {
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(join(CACHE, 'shell-passed'), sourceHash());
}

process.exit(failed.length ? 1 : skipped.length ? 3 : 0);
