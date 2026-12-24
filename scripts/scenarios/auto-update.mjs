// The board updating itself (2026-10-12), as the page sees it. The server's checkout is a throwaway clone of a bare
// "origin" that a second clone pushes to (test/update.test.mjs has the server's side); the agent's restart is a stand-in
// that writes it was asked, and the scenario restarts the server itself, as launchd would. What this checks: the
// settings' Updates row says where the checkout stands; the switch is off by default (2026-10-13), so a commit that
// changes the page is said — the status bar's *1 new commit*, *update now* in the settings — and taken, the page
// reloaded at once, only when asked; switched on, one pulled by the server on its own waits for the page to be left be
// — not under a dialog, not while keys are pressed — and then reloads it; one that changes the server too waits for the
// new server before the page reloads, and for what you were writing meanwhile — a dialog's box, keys typed at a Claude
// that asks something by then —; the switch is the server's. The status bar says it all as it goes: a page waiting
// to be reloaded, the restart, a step under way with its bar (the packages, slowed down here), new commits not taken
// and why — a click opening Settings › Updates, or, on news *update now* would take, taking it (2026-10-14: *1 new commit
// · update*), over a file changed here too unless the commits change it (2026-10-15). Last (2026-10-14): a commit made
// in the checkout itself, which no pull brings, leaves the installed app behind mac/ — said in the bar and the settings,
// and a click on the bar's word rebuilds it alone. Every commit is signed by the project's own key, which its
// .github/allowed_signers names, and one that is not is never taken, said as such; a rewritten history whose tip names
// every commit here is followed (2026-11-06).
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPage } from '../../lib/page.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const root = tmpDir('peix-upd-');
const origin = join(root, 'origin.git');
const co = join(root, 'co');
const dev = join(root, 'dev');
const marks = join(root, 'marks');

const signer = join(root, 'signer');

execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'test', '-f', signer]);

const signs = (sign = true) =>
  sign
    ? ['-c', 'gpg.format=ssh', '-c', `user.signingkey=${signer}`, '-c', 'commit.gpgsign=true']
    : ['-c', 'commit.gpgsign=false'];

const gitAs = (sign, cwd, ...args) =>
  execFileSync('git', [...signs(sign), '-c', 'core.hooksPath=/dev/null', '-C', cwd, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim();

const git = (cwd, ...args) => gitAs(true, cwd, ...args);

const write = files => {
  for (const [file, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dev, file)), { recursive: true });
    writeFileSync(join(dev, file), body);
  }
};

const TINY = `import { createServer } from 'node:http';\nconst s = createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); });\ns.listen(Number(process.env.PORT), '127.0.0.1', () => console.log('[tiny] listening on ' + process.env.PORT));\nprocess.on('SIGTERM', () => process.exit(0));\n`;
const PAGE = readPage(); // put together: the tiny project's page is one file

mkdirSync(dev);
git(dev, 'init', '-q', '-b', 'main');

write({
  'server.mjs': TINY,
  'public/index.html': PAGE,
  '.github/allowed_signers': `test@example.com namespaces="git" ${readFileSync(`${signer}.pub`, 'utf8').trim().split(' ').slice(0, 2).join(' ')}\n`,
});

for (const file of [
  'lib/platform.mjs',
  'lib/testserver.mjs',
  'lib/page.mjs',
  'scripts/check-page.mjs',
  'mac/Sources/main.swift',
  'mac/Sources/Keys.swift',
]) {
  cpSync(join(ROOT, file), join(dev, file));
}

git(dev, 'add', '-A');
git(dev, 'commit', '-q', '-m', 'the first');
git(root, 'init', '-q', '--bare', '-b', 'main', origin);
git(dev, 'remote', 'add', 'origin', origin);
git(dev, 'push', '-q', '-u', 'origin', 'main');
git(root, 'clone', '-q', origin, co);

const restart = join(root, 'restart');
const npm = join(root, 'npm');
const build = join(root, 'build');
const app = join(root, 'peixAIrada.app');
const plist = join(app, 'Contents', 'Info.plist');

writeFileSync(restart, `#!/bin/sh\necho "restart $*" >> "${marks}"\n`);
chmodSync(restart, 0o755);

// the installed app, stamped as build.sh stamps it — built from the checkout's mac/ as it stands — and its build's stand-in
const stamp = () => {
  mkdirSync(dirname(plist), { recursive: true });

  writeFileSync(
    plist,
    `<plist><dict><key>PeixSource</key><string>${git(co, 'rev-parse', 'HEAD:mac')}</string></dict></plist>\n`,
  );
};

stamp();

writeFileSync(
  build,
  `#!/bin/sh\necho "build $*" >> "${marks}"\nsleep 2\nprintf '<plist><dict><key>PeixSource</key><string>%s</string></dict></plist>\\n' "$(git -C "${co}" rev-parse HEAD:mac)" > "${plist}"\necho "installed → /Applications/peixAIrada.app"\n`,
);

chmodSync(build, 0o755);
writeFileSync(npm, '#!/bin/sh\nsleep 3\n');
chmodSync(npm, 0o755); // a slow install: long enough to see the step
let pushCount = 0;

/** a commit on origin, as from someone else's machine; its sha
 *  @param {Record<string, string>} [files] each file's path and text */
const push = (files = { 'public/index.html': `${PAGE}<!-- ${++pushCount} -->\n` }, sign = true) => {
  write(files);
  git(dev, 'add', '-A');
  gitAs(sign, dev, 'commit', '-q', '-m', `change ${pushCount}`);
  git(dev, 'push', '-q');
  return git(dev, 'rev-parse', 'HEAD');
};

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: {
    UPDATE_DIR: co,
    UPDATE_RESTART_BIN: restart,
    NPM_BIN: npm,
    UPDATE_QUIET_MS: '0',
    TRYOUT_MS: '300',
    UPDATE_BUILD_BIN: build,
    BOARD_APP: app,
    UPDATE_CHANNEL: 'main', // every commit: the stories here are a tip's (releases: release-notes.mjs)
  },
};

export default async function (ctx) {
  const out = {};
  const mark = () => ctx.evaluate(`window.__mark = 1`);

  const reloaded = what =>
    ctx.waitFor(`!window.__mark && window.peix?.state().snapshots > 0`, { timeout: 25_000, what });

  const say = () => ctx.evaluate(`document.querySelector('#updSay').textContent`);

  const row = () =>
    ctx.evaluate(
      `({ word: document.querySelector('#updWord').textContent, more: !document.querySelector('#updMore').hidden })`,
    );

  const more = () => ctx.evaluate(`document.querySelector('#updMore div').textContent`);

  const seg = () =>
    ctx.evaluate(
      `(b => b && { cls: b.className, text: b.textContent, tip: b.title, p: b.querySelector('i')?.style.getPropertyValue('--p') || null, take: b.dataset.take || null })(document.querySelector('#sbRight .upg'))`,
    );

  const barShot = label =>
    ctx
      .evaluate(
        `(r => ({ x: r.left, y: r.top - 4, width: Math.min(r.width, 900), height: r.height + 8 }))(document.querySelector('#sbar').getBoundingClientRect())`,
      )
      .then(clip => ctx.shot(label, clip));

  try {
    // where it stands
    await ctx.cmd('Comma');

    await ctx.waitFor(
      `document.querySelector('#settings').open && /not looked yet/.test(document.querySelector('#updSay').textContent)`,
      { what: 'the Updates row, before a look' },
    );

    await ctx.evaluate(`document.querySelector('#updBtn').click()`);

    await ctx.waitFor(`/up to date/.test(document.querySelector('#updSay').textContent)`, {
      what: 'a look: up to date',
    });

    out.first = await say();

    ctx.assert.match(
      out.first,
      new RegExp(
        `^up to date · ${git(co, 'rev-parse', '--short=7', 'HEAD')} · looked \\d+s ago · it looks only when asked`,
      ),
      out.first,
    );

    ctx.assert.deepEqual(
      await row(),
      { word: 'Up to date', more: true },
      'Up to date, and why it looks only when asked under Details',
    );

    ctx.assert.equal(await ctx.evaluate(`document.querySelector('#autoUpdate').checked`), false, 'off by default');
    ctx.assert.equal(await seg(), null, 'up to date: the status bar says nothing');
    await ctx.evaluate(`document.querySelector('#updRow').scrollIntoView({ block: 'center' })`);
    await ctx.settle();

    await ctx.shot(
      '1-up-to-date',
      await ctx.evaluate(
        `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('#settings').getBoundingClientRect())`,
      ),
    );

    // a commit nobody the board trusts signed (2026-11-06): said in the bar and the settings, no update now — then gone
    // from origin again, as if pushed by mistake
    push(undefined, false);
    await ctx.evaluate(`document.querySelector('#updBtn').click()`);

    await ctx.waitFor(`document.querySelector('#updWord').textContent === 'Not signed'`, {
      what: 'an unsigned commit, said',
    });

    out.unsigned = {
      say: await say(),
      seg: await seg(),
      button: await ctx.evaluate(`document.querySelector('#updBtn').textContent`),
      more: await more(),
    };

    ctx.assert.match(out.unsigned.say, /^1 new commit on origin\/main, not taken: [0-9a-f]{7} is not signed/);

    ctx.assert.deepEqual(
      [out.unsigned.seg?.text, out.unsigned.seg?.take, out.unsigned.button],
      ['1 new commit · not signed', null, 'Check now'],
      'no update now, in the bar or the settings',
    );

    ctx.assert.match(
      out.unsigned.more,
      /signed by a key in \.github\/allowed_signers.*the new commit: [0-9a-f]{7} change \d+ — test/,
    );

    git(dev, 'reset', '-q', '--hard', 'HEAD~1');
    git(dev, 'push', '-q', '--force');
    await ctx.evaluate(`document.querySelector('#updBtn').click()`);
    await ctx.waitFor(`/up to date/.test(document.querySelector('#updSay').textContent)`, { what: 'up to date again' });

    // check now, with a commit that changes the page: said, not taken — the status bar's alert, update now offered
    const first = git(co, 'rev-parse', 'HEAD');
    const pageCommit = push();

    await mark();
    await ctx.evaluate(`document.querySelector('#updBtn').click()`);

    await ctx.waitFor(`document.querySelector('#updBtn').textContent === 'Update now'`, {
      what: 'update now, offered',
    });

    ctx.assert.equal(git(co, 'rev-parse', 'HEAD'), first, 'not pulled');
    out.offered = await say();
    ctx.assert.match(out.offered, /^1 new commit on origin\/main — Update now takes them/);

    await ctx.waitFor(`document.querySelector('#sbRight .upg.new')`, {
      what: 'the status bar saying a new commit came',
    });

    out.newSeg = await seg();

    ctx.assert.equal(
      out.newSeg.text,
      '1 new commit · update',
      'the news and what a click does: off is the default, not a reason',
    );

    ctx.assert.match(out.newSeg.tip, /Update now takes them .* — click to update now$/);
    await barShot('0-bar-new');

    // update now: pulled, and the page reloaded at once — the dialog notwithstanding
    await ctx.evaluate(`document.querySelector('#updBtn').click()`);
    await reloaded('the page reloaded at once');
    ctx.assert.equal(git(co, 'rev-parse', 'HEAD'), pageCommit, 'pulled');
    out.after = await ctx.evaluate(`window.peix.state().reload`);
    ctx.assert.equal(out.after, null, 'a page loaded after the update wants nothing more');
    await ctx.waitFor(`document.querySelector('#sbRight .upg')`, { what: 'the status bar saying it' });

    ctx.assert.deepEqual(
      await seg().then(segment => [segment.cls, segment.text]),
      ['seg upg done', 'updated · 1 commit'],
      'for a minute, what came',
    );

    // switched on, pulled by the server on its own: the page waits while a dialog is up and while keys are pressed, then reloads
    await mark();
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings again' });
    await ctx.evaluate(`document.querySelector('#autoUpdate').click()`);

    for (let attempt = 0; attempt < 30 && (await ctx.server.api('api/update')).body.on !== true; attempt++) {
      await ctx.sleep(100);
    }

    ctx.assert.equal((await ctx.server.api('api/update')).body.on, true, 'the server switched on');
    const autoCommit = push();

    await ctx.server.post('/api/update', {});
    ctx.assert.equal(git(co, 'rev-parse', 'HEAD'), autoCommit);
    await ctx.waitFor(`window.peix.state().reload?.why === 'dialog'`, { what: 'the reload waiting on the dialog' });
    out.pageSeg = await seg();
    ctx.assert.deepEqual([out.pageSeg.cls, out.pageSeg.text], ['seg upg page', 'updated · reload the page']);
    ctx.assert.match(out.pageSeg.tip, /once you leave it be \(a dialog is up\) — click to reload it now/);

    // a key a second, the first before the dialog goes: a test server's page waits 3 s left be (RELOAD_IDLE_MS, short
    // in lib/testserver.mjs), less than the dialog was up
    for (let press = 0; press < 4; press++) {
      await ctx.send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: 'Shift',
        code: 'ShiftLeft',
        windowsVirtualKeyCode: 16,
      });

      await ctx.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Shift',
        code: 'ShiftLeft',
        windowsVirtualKeyCode: 16,
      });

      if (!press) await ctx.evaluate(`document.querySelector('#settings').close()`);
      if (press < 3) await ctx.sleep(1000); // the last read at once, the bar's picture with it, well within the wait
    }

    out.waiting = await ctx.evaluate(`window.peix?.state().reload`);
    ctx.assert.deepEqual(out.waiting, { to: autoCommit, why: 'input' }, 'keys pressed a moment ago: not yet');
    ctx.assert.match((await seg()).tip, /\(you are at it\)/);
    await barShot('2-bar-reload');
    await reloaded('the page reloaded once left be');

    // a commit that changes the server and the page, asked for here: the page waits for the new server
    await mark();
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings once more' });

    const serverCommit = push({
      'server.mjs': `${TINY}// ${++pushCount}\n`,
      'public/index.html': `${PAGE}<!-- ${pushCount} -->\n`,
    });

    await ctx.evaluate(`document.querySelector('#updBtn').click()`);
    await ctx.waitFor(`window.peix.state().reload?.why === 'server'`, { what: 'the reload waiting on the server' });
    ctx.assert.equal(git(co, 'rev-parse', 'HEAD'), serverCommit);
    out.restartSeg = await seg();

    ctx.assert.deepEqual(
      [out.restartSeg.cls, out.restartSeg.text, out.restartSeg.p],
      ['seg upg run', 'restarting the server…', '0.88'],
      'the last of four steps',
    );

    for (let attempt = 0; attempt < 40 && !existsSync(marks); attempt++) await ctx.sleep(100);
    ctx.assert.equal(readFileSync(marks, 'utf8').trim(), 'restart restart --detached', 'the agent asked to restart');
    await ctx.sleep(1500);
    ctx.assert.equal(await ctx.evaluate(`window.__mark`), 1, 'not before the server is back');
    await ctx.server.restart(); // as launchd would
    await reloaded('the page reloaded from the new server');

    // the same with words begun while it restarts: the page waits for the box, then for the keys
    const chat = ctx.fixture.chats[1].id;
    const card = `document.querySelector('#slist > .card[data-id="${chat}"] .title')`;

    await ctx.openChat(chat);
    await ctx.key('KeyC');
    await ctx.waitPrompt();
    await mark();

    push({
      'server.mjs': `${TINY}// ${++pushCount}\n`,
      'public/index.html': `${PAGE}<!-- ${pushCount} -->\n`,
    });

    rmSync(marks);
    await ctx.evaluate(`document.querySelector('#updBtn').click()`);
    for (let attempt = 0; attempt < 100 && !existsSync(marks); attempt++) await ctx.sleep(100);
    const { proc } = ctx.server;
    const ended = new Promise(resolve => proc.once('exit', resolve));

    proc.kill('SIGTERM');
    await ended;
    await ctx.waitFor(`window.peix.term(0).ws !== 1`, { what: 'the drawer lost' });

    for (const key of 'no, wait') {
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    }

    const [entry] = readdirSync(join(ctx.fixture.dir, 'sessions')).filter(name => /^\d+\.json$/.test(name));
    const registry = join(ctx.fixture.dir, 'sessions', entry);

    writeFileSync(registry, JSON.stringify({ ...JSON.parse(readFileSync(registry, 'utf8')), status: 'waiting' }));

    await ctx.evaluate(
      `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(${card})`,
    );

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(b => /Send to this chat/.test(b.innerText)).click()`,
    );

    await ctx.waitFor(`document.querySelector('#handoff').open`, { what: 'the Send to… box' });
    await ctx.fill('#hoText', 'half a message');
    await ctx.server.restart();
    await ctx.waitFor(`window.peix.state().reload?.why === 'words'`, { what: 'the reload waiting on the box' });
    await ctx.sleep(1500);
    ctx.assert.equal(await ctx.evaluate(`document.querySelector('#hoText').value`), 'half a message');
    await ctx.evaluate(`document.querySelector('#hoCancel').click()`);
    await ctx.waitFor(`document.querySelector('.taway button')`, { what: 'the keys, not typed' });
    await ctx.waitFor(`window.peix.state().reload?.why === 'keys'`, { what: 'the reload waiting on them' });
    await ctx.sleep(1500);

    ctx.assert.match(
      await ctx.evaluate(`document.querySelector('.taway').innerText`),
      /^Not typed “no, wait”: it is asking you something/,
    );

    await ctx.evaluate(`document.querySelector('.taway [data-kept="drop"]').click()`);
    await reloaded('the page, once they are dropped');

    // a step that takes a while — the packages — said with its bar as it runs
    push({ 'package.json': `{ "name": "tiny", "version": "${++pushCount}.0.0" }\n` });
    await ctx.evaluate(`document.querySelector('#updBtn').click()`);

    await ctx.waitFor(`document.querySelector('#sbRight .upg.run')?.textContent === 'installing the packages…'`, {
      what: 'the packages, being installed',
    });

    out.npmSeg = await seg();
    ctx.assert.equal(out.npmSeg.p, '0.38', 'the second of four steps');
    ctx.assert.match(await say(), /^updating to \w{7} — installing the packages \(2 of 4\)…/);
    await barShot('3-bar-installing');

    await ctx.waitFor(`document.querySelector('#sbRight .upg.run')?.textContent === 'restarting the server…'`, {
      timeout: 10_000,
      what: 'the restart, next',
    });

    await ctx.server.restart();

    await ctx.waitFor(`document.querySelector('#sbRight .upg.done')`, {
      timeout: 10_000,
      what: 'done, once the server is back',
    });

    // the switch is the server's
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings, last' });
    await ctx.evaluate(`document.querySelector('#autoUpdate').click()`);

    for (let attempt = 0; attempt < 30 && (await ctx.server.api('api/update')).body.on !== false; attempt++) {
      await ctx.sleep(100);
    }

    ctx.assert.equal((await ctx.server.api('api/update')).body.on, false, 'the server switched off');
    push();
    await ctx.evaluate(`document.querySelector('#updBtn').click()`);

    await ctx.waitFor(`document.querySelector('#updBtn').textContent === 'Update now'`, {
      what: 'update now, offered',
    });

    out.off = await say();
    ctx.assert.match(out.off, /^1 new commit on origin\/main — Update now takes them/);
    await ctx.evaluate(`document.querySelector('#settings').close()`);

    await ctx.waitFor(`document.querySelector('#sbRight .upg.new')`, {
      what: 'the status bar saying new commits wait',
    });

    out.offSeg = await seg();

    ctx.assert.deepEqual(
      [out.offSeg.text, out.offSeg.take],
      ['1 new commit · update', '1'],
      'what a click on it does, said',
    );

    await barShot('4-bar-new');

    // a tracked change here (2026-10-15): said by name, and pulled over by a click — git keeps it
    const dirty = join(co, 'scripts', 'check-page.mjs');
    const clean = readFileSync(dirty, 'utf8');

    writeFileSync(dirty, `${clean}// mine\n`);
    await ctx.server.post('/api/update', {});

    await ctx.waitFor(`/leaves/.test(document.querySelector('#sbRight .upg.new')?.title)`, {
      what: 'the status bar naming the change it keeps',
    });

    out.keepSeg = await seg();

    ctx.assert.deepEqual(
      [out.keepSeg.text, out.keepSeg.take],
      ['1 new commit · update', '1'],
      'a change the commits do not touch stops nothing',
    );

    ctx.assert.match(
      out.keepSeg.tip,
      /^1 new commit on origin\/main — Update now takes them and leaves scripts\/check-page\.mjs changed here as it is · /,
    );

    // one the new commits change too: not pulled — the word says why, and a click opens Settings › Updates, which name it
    // and say how to discard it
    const mine = join(co, 'public', 'index.html');
    const theirs = readFileSync(mine, 'utf8');

    writeFileSync(mine, `${theirs}<!-- mine -->\n`);
    await ctx.server.post('/api/update', {});

    await ctx.waitFor(`document.querySelector('#sbRight .upg.new')?.textContent === '1 new commit · changes here'`, {
      what: 'the status bar saying why it is not taken',
    });

    out.changesSeg = await seg();
    ctx.assert.equal(out.changesSeg.take, null, 'nothing a click could take');
    ctx.assert.match(out.changesSeg.tip, / — click for Settings › Updates & access$/);
    await ctx.evaluate(`document.querySelector('#sbRight .upg').click()`);

    await ctx.waitFor(
      `document.querySelector('#settings').open && document.querySelector('#settings [data-tab="system"]').classList.contains('on') && document.querySelector('#updRow').classList.contains('sflash')`,
      { what: 'a click opening the settings at Updates' },
    );

    out.changes = await say();

    ctx.assert.match(
      out.changes,
      /^1 new commit on origin\/main, not pulled: public\/index\.html changed here, and the new commits change it too · looked/,
    );

    // a status row (2026-10-16): its state in a word, the command that clears the way under Details
    ctx.assert.deepEqual(
      await row(),
      { word: 'Waiting on your changes', more: true },
      'said in a word, the command under Details',
    );

    ctx.assert.match(
      await more(),
      /^commit or discard it \(cd \S+ && git checkout HEAD -- public\/index\.html discards\), then Check now/,
    );

    ctx.assert.equal(await ctx.evaluate(`document.querySelector('#updBtn').textContent`), 'Check now');
    await ctx.settle();
    await ctx.evaluate(`document.querySelector('#updRow').scrollIntoView({ block: 'center' })`);
    await ctx.settle();

    await ctx.shot(
      '2-changes',
      await ctx.evaluate(
        `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('#settings').getBoundingClientRect())`,
      ),
    );

    // that change undone: a click on the word takes the commit over the other, which stays, the page reloaded at once
    writeFileSync(mine, theirs);
    await ctx.evaluate(`document.querySelector('#settings').close()`);
    await ctx.server.post('/api/update', {});

    await ctx.waitFor(
      `document.querySelector('#sbRight .upg.new')?.textContent === '1 new commit · update' && !/discards/.test(document.querySelector('#sbRight .upg.new').title)`,
      { what: 'the commit takeable again' },
    );

    const devHead = git(dev, 'rev-parse', 'HEAD');

    await mark();
    await ctx.evaluate(`document.querySelector('#sbRight .upg').click()`);
    await reloaded('the page reloaded after a click on the bar');
    ctx.assert.equal(git(co, 'rev-parse', 'HEAD'), devHead, 'pulled by the click');
    ctx.assert.equal(readFileSync(dirty, 'utf8'), `${clean}// mine\n`, 'the change kept');
    writeFileSync(dirty, clean);

    // origin's history rewritten (2026-11-06): every commit made again, signed, its tip naming the ones it replaces — said
    // as such, and followed by a click on the word, onto the new history
    const replaced = git(dev, 'rev-list', 'HEAD').split('\n');

    for (const [setting, value] of [
      ['gpg.format', 'ssh'],
      ['user.signingkey', signer],
      ['commit.gpgsign', 'true'],
    ]) {
      git(dev, 'config', setting, value);
    }

    git(dev, 'rebase', '-q', '--root', '--force-rebase');
    write({ '.github/rewritten': `${replaced.join('\n')}\n` });
    git(dev, 'add', '-A');
    git(dev, 'commit', '-q', '-m', 'the commits it replaces');
    git(dev, 'push', '-q', '--force');
    const rw = git(dev, 'rev-parse', 'HEAD');

    await ctx.server.post('/api/update', {});

    await ctx.waitFor(`document.querySelector('#sbRight .upg.new')?.textContent === 'history rewritten · update'`, {
      what: 'the rewritten history, said in the bar',
    });

    out.rewritten = { say: await say(), word: (await row()).word, more: await more() };

    ctx.assert.match(
      out.rewritten.say,
      /^origin\/main's history rewritten, 1 new commit besides — Update now follows it/,
    );

    ctx.assert.equal(out.rewritten.word, 'History rewritten');

    ctx.assert.match(
      out.rewritten.more,
      /^every commit here is one it names as rewritten \(\.github\/rewritten\), so none of them is lost/,
    );

    await ctx.evaluate(`document.querySelector('#sbRight .upg').click()`);

    await ctx.waitFor(`/up to date/.test(document.querySelector('#updSay').textContent)`, {
      what: 'onto the rewritten history',
    });

    ctx.assert.equal(git(co, 'rev-parse', 'HEAD'), rw, 'followed by the click');

    // a commit made here, to mac/: nothing to pull, and the app behind it all the same — said, and rebuilt alone
    ctx.assert.equal(
      readFileSync(marks, 'utf8').includes('build'),
      false,
      'no build while the app was built from mac/ as it stands',
    );

    writeFileSync(
      join(co, 'mac', 'Sources', 'main.swift'),
      `${readFileSync(join(co, 'mac', 'Sources', 'main.swift'), 'utf8')}// mine\n`,
    );

    git(co, 'commit', '-q', '-am', 'a change of mine, never pushed');
    await ctx.server.post('/api/update', {});

    await ctx.waitFor(`document.querySelector('#sbRight .upg.new')`, {
      what: 'the status bar saying the app is behind',
    });

    out.appSeg = await seg();
    ctx.assert.deepEqual([out.appSeg.text, out.appSeg.take], ['the app is behind · rebuild', '1']);

    ctx.assert.match(
      out.appSeg.tip,
      /ahead of origin\/main — nothing to pull · the app is behind mac\/ here — Update now rebuilds it .* — click to rebuild it now \(it quits and opens again\)$/,
    );

    await barShot('5-bar-app');
    await ctx.cmd('Comma');

    await ctx.waitFor(
      `document.querySelector('#settings').open && document.querySelector('#updBtn').textContent === 'Update now'`,
      { what: 'update now, for the app, in the settings too' },
    );

    await ctx.evaluate(`document.querySelector('#updRow').scrollIntoView({ block: 'center' })`);
    await ctx.settle();

    await ctx.shot(
      '3-app-behind',
      await ctx.evaluate(
        `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('#settings').getBoundingClientRect())`,
      ),
    );

    await ctx.evaluate(`document.querySelector('#settings').close()`);
    await ctx.evaluate(`document.querySelector('#sbRight .upg').click()`); // the bar's word, as the button would

    await ctx.waitFor(`document.querySelector('#sbRight .upg.run')?.textContent === 'rebuilding the app…'`, {
      what: 'the app, being rebuilt',
    });

    ctx.assert.match(await say(), /rebuilding the app…/);

    await ctx.waitFor(
      `!document.querySelector('#sbRight .upg:is(.new, .run, .err)') && /^[0-9a-f]{7} is 1 commit ahead/.test(document.querySelector('#updSay').textContent) && !/the app/.test(document.querySelector('#updSay').textContent)`,
      { timeout: 10_000, what: 'the app rebuilt: nothing left to say' },
    );

    ctx.assert.ok(readFileSync(marks, 'utf8').includes('build install --detached'), 'build.sh asked to install');

    // and a commit on origin as well: diverged, not pulled — the settings say how to put the one here on top (2026-10-15)
    push();
    await ctx.server.post('/api/update', {});

    await ctx.waitFor(`document.querySelector('#sbRight .upg.new')?.textContent === '1 new commit · diverged'`, {
      what: 'the status bar saying the branch diverged',
    });

    out.diverged = await say();

    ctx.assert.match(
      out.diverged,
      /^this checkout and origin\/main have each moved on, 1 here and 1 there — not pulled/,
    );

    ctx.assert.equal((await row()).word, 'Diverged');
    ctx.assert.match(await more(), /^cd \S+ && git pull --rebase puts the one here on top, then Check now/);
    return out;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
