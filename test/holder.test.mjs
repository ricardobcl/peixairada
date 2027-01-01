// The holder on its own (lib/termhold.mjs), no server: a spec in a folder, the holder over it, its socket spoken to
// directly — what a page gets on attach, and how many cells a character takes there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { graphemes } from '../lib/graphemes.mjs';
import { FALLBACK_SHELL } from '../lib/platform.mjs';
import { tmpDir, waitFor } from '../lib/testserver.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { Terminal } = await import('@xterm/headless').then(imported => imported.default ?? imported);

const { UnicodeGraphemesAddon } = await graphemes();

/** A page's xterm: the size, the history and the widths the page gives it (public/js/chat/xterm.js, ensureXterm). */
function pageXterm(cols = 80, rows = 24) {
  const term = new Terminal({ cols, rows, scrollback: 5000, allowProposedApi: true });

  term.loadAddon(new UnicodeGraphemesAddon());
  return term;
}

/** @returns {Promise<void>} */
const written = (term, data) => new Promise(resolve => term.write(data, resolve));

/**
 * A holder running `script` under /bin/sh, with its socket: `snap()` asks for the screen as a page attaching would,
 * `type()` types keys, `hello` is what it said first, `end()` ends it. A zsh with no rc of the user's runs it, as for a drawer.
 * @param {string} script @param {{ env?: Record<string, string>, cols?: number, rows?: number }} [opts]
 */
async function loneHolder(script, { env = {}, cols = 80, rows = 24 } = {}) {
  const dir = tmpDir('peix-h-');
  const id = 'thold';
  const zdot = join(dir, 'zdot');

  mkdirSync(zdot);
  writeFileSync(join(zdot, '.zshrc'), ''); // with none at all, a Linux's zsh opens its first-run questions

  writeFileSync(
    join(dir, `${id}.json`),
    JSON.stringify({
      id,
      cwd: dir,
      bin: '/bin/sh',
      args: ['-c', script],
      shell: false,
      sh: FALLBACK_SHELL,
      cols,
      rows,
    }),
  );

  const holder = spawn(process.execPath, [join(ROOT, 'lib', 'termhold.mjs'), dir, id], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, ZDOTDIR: zdot, ...env },
  });

  let log = '';

  holder.stderr.setEncoding('utf8');
  holder.stderr.on('data', chunk => (log += chunk));

  const sock = await waitFor(
    () =>
      new Promise(res => {
        const socket = connect(join(dir, `${id}.sock`));

        socket.once('connect', () => res(socket));
        socket.once('error', () => res(null));
      }),
    { what: "the holder's socket" },
  );

  sock.setEncoding('utf8');
  let buf = '';
  let hello = null;
  const waiting = [];

  sock.on('data', chunk => {
    buf += chunk;
    let index;

    while ((index = buf.indexOf('\n')) >= 0) {
      const message = JSON.parse(buf.slice(0, index));

      buf = buf.slice(index + 1);
      if (message.t === 'hello') hello = message;
      if (message.t === 'snap') waiting.shift()?.(message);
    }
  });

  await waitFor(() => hello, { what: 'its hello' });

  return {
    hello,
    dir,
    pid: holder.pid,
    log: () => log,
    /** @returns {Promise<{ d: string, cols: number, rows: number, upto: number }>} */
    snap: () =>
      new Promise(resolve => {
        waiting.push(resolve);
        sock.write(`${JSON.stringify({ t: 'snap' })}\n`);
      }),
    send: message => sock.write(`${JSON.stringify(message)}\n`),
    type: keys => sock.write(`${JSON.stringify({ t: 'in', d: keys })}\n`),
    end: async () => {
      sock.end();
      holder.kill('SIGTERM');
      if (holder.exitCode === null && !holder.signalCode) await new Promise(resolve => holder.on('exit', resolve));
      return holder.signalCode;
    },
  };
}

/** The holder's screen, as a page that attached draws it. */
async function attached(holder, what) {
  let snap;

  await waitFor(
    async () => {
      snap = await holder.snap();
      return snap.d.includes(what);
    },
    { what: `a snapshot with ${what} in it` },
  );

  const page = pageXterm(snap.cols, snap.rows);

  await written(page, snap.d);
  return page;
}

for (const engine of ['ghostty', 'xterm']) {
  test(`a character takes as many cells in a drawer as Claude Code counts for it, in the holder and the page alike: ${engine} (2026-12-19)`, async () => {
    // string-width's counts, which Claude Code lays its screen out by: an emoji, a VS16 heart, a skin tone, a ZWJ family
    // and a CJK ideograph are 2 cells each, ⏺ one. Then a write by column, as Claude Code's redraws are: Z over the D at
    // 16. A holder on xterm's own Unicode 6 table had that D at 15, and the Z after it, on every page that attached to it.
    const line = 'A😀B❤️C👍🏽D👨‍👩‍👧E中⏺D';

    const holder = await loneHolder(`printf '%s\\r\\033[16CZ' '${line}'; exec sleep 30`, {
      env: { TERM_ENGINE: engine },
    });

    try {
      assert.equal(holder.hello.engine, engine, 'the holder says which engine keeps its screen');
      if (engine === 'xterm') assert.match(holder.log(), /the screen is xterm's: TERM_ENGINE=xterm/);
      const page = await attached(holder, 'Z');
      const buffer = page.buffer.active;
      const row = buffer.getLine(buffer.cursorY);

      assert.equal(row?.translateToString(true), 'A😀B❤️C👍🏽D👨‍👩‍👧E中⏺Z');
      assert.equal(buffer.cursorX, 17, 'the cursor after the Z, where Claude Code has it');
      assert.equal(row?.getCell(10)?.getChars(), '👨‍👩‍👧', 'the family in one cell, two wide');
      assert.equal(row?.getCell(10)?.getWidth(), 2);
    } finally {
      await holder.end();
    }
  });
}

const LINES = Array.from({ length: 80 }, (_, index) => `line ${index} of a pasted text, about forty-odd characters`);

test('typed at a program that reads late: all of it arrives, in order, and the holder waits without spinning', async () => {
  const lone = await loneHolder(`sleep 3; head -n ${LINES.length} > read.txt; echo all read`);

  try {
    lone.type(`${LINES.join('\r')}\r`);
    await new Promise(resolve => setTimeout(resolve, 500));

    const cpu = () => {
      const time = execFileSync('/bin/ps', ['-o', 'time=', '-p', String(lone.pid)], { encoding: 'utf8' });

      return time
        .trim()
        .split(':')
        .reduce((sum, part) => sum * 60 + Number(part), 0);
    };

    const before = cpu();

    await new Promise(resolve => setTimeout(resolve, 1500));
    assert.ok(cpu() - before < 0.5, `${(cpu() - before).toFixed(2)} s of CPU in 1.5 s`);

    const read = await waitFor(
      () => {
        const text = existsSync(join(lone.dir, 'read.txt')) ? readFileSync(join(lone.dir, 'read.txt'), 'utf8') : '';

        return text.split('\n').length > LINES.length && text;
      },
      { what: 'every line read' },
    );

    assert.equal(read, `${LINES.join('\n')}\n`);
  } finally {
    await lone.end();
  }
});

test('⌃C ends a program that does not read, however much was typed at it, and none of that runs after it', async () => {
  const lone = await loneHolder(
    'trap "echo stopped" INT; sleep 30; sleep 0.5; IFS= read -t 1 line; echo "after: [$line]"; sleep 5',
  );

  try {
    await new Promise(resolve => setTimeout(resolve, 500));
    lone.type(`${LINES.join('\r')}\r`);
    await new Promise(resolve => setTimeout(resolve, 300));
    lone.type('\x03');

    const screen = await waitFor(
      async () => {
        const { d } = await lone.snap();

        return /after: \[/.test(d) && d;
      },
      { what: 'the program after it', timeout: 8000 },
    );

    assert.match(screen, /stopped/);
    assert.match(screen, /after: \[\]/, 'nothing left to read');
  } finally {
    await lone.end();
  }
});

test("an ended drawer's holder goes by a signal, its files gone: Node's own exit can hang for good", async () => {
  const lone = await loneHolder('sleep 30');

  assert.equal(await lone.end(), 'SIGKILL');
  assert.deepEqual(readdirSync(lone.dir), ['zdot'], 'its spec and its socket gone');
});
