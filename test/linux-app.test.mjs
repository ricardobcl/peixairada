// What the Linux window decides (linux/app/rules.mjs), without the window: scripts/app.mjs drives the real one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as rules from '../linux/app/rules.mjs';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const at = address => {
  const { protocol, hostname, port, pathname } = new URL(address);
  const scheme = protocol.slice(0, -1);

  return { scheme, host: hostname, port: +port || { http: 80, https: 443 }[scheme] || 0, path: pathname };
};

test('the board is its own origin alone', () => {
  assert.ok(rules.isBoard(at('http://127.0.0.1:7331/#x'), 7331));

  for (const other of [
    'http://localhost:7331/',
    'http://127.0.0.1:7332/',
    'https://127.0.0.1:7331/',
    'http://127.0.0.1.evil.example:7331/',
    'http://127.0.0.1:7331@evil.example/',
  ]) {
    assert.equal(rules.isBoard(at(other), 7331), false, other);
  }

  assert.equal(rules.isBoard(null, 7331), false);
});

test('what is handed to another program: the web, mail and the editors, never a file or a shell', () => {
  for (const yes of ['https://example.com/', 'mailto:a@example.com', 'vscode://file/x', 'zed://file/x']) {
    assert.ok(rules.mayHandOn(at(yes), { board: true }), yes);
  }

  for (const no of ['file:///etc/passwd', 'ssh://host/', 'javascript:alert(1)', 'data:text/html,x']) {
    assert.equal(rules.mayHandOn(at(no)), false, no);
  }

  assert.equal(rules.mayHandOn(at('vscode://some.extension/run'), { board: true }), false, 'an extension’s handler');
  assert.equal(rules.mayHandOn(null), false);
  assert.equal(rules.mayAskOut(at('https://example.com/')), false, 'a page’s web link is a tab, not another program');
});

test('a page of this computer’s own is known by every name it has', () => {
  for (const yes of [
    'http://localhost:3000/',
    'http://a.localhost/',
    'http://127.9.9.9/',
    'http://[::1]/',
    'http://0.0.0.0/',
    'http://[::ffff:127.0.0.1]/',
  ]) {
    assert.ok(rules.isLocal(at(yes)), yes);
  }

  for (const no of ['https://localhost.example.com/', 'https://example.com/', 'http://192.168.1.2/']) {
    assert.equal(rules.isLocal(at(no)), false, no);
  }
});

test('a page of the web’s, or the editor’s, takes none of this computer’s into its store', () => {
  const dev = at('http://localhost:3000/');
  const web = at('https://example.com/');
  const editor = at('http://127.0.0.1:7332/?folder=/x');

  assert.ok(rules.isStray('gh:https://example.com/', dev, {}, web));
  assert.equal(rules.isStray('gh:http://localhost:3000/', dev, {}, dev), false);
  assert.equal(rules.isStray('ghk:https://example.com/', dev, {}, web), false, 'a store of its own');
  assert.equal(rules.isStray('ide:http://127.0.0.1:7332/', editor, {}, editor), false);
  assert.ok(rules.isStray('ide:http://127.0.0.1:7332/', dev, {}, editor));
});

test('room for sixteen: the oldest of another chat’s goes first, never one on show, nor a login of this chat’s', () => {
  const order = [...Array(15)].map((_, index) => `gh:${index}`);

  assert.deepEqual(rules.letGo(order, { shown: [], kept: [] }), []);
  assert.deepEqual(rules.letGo([...order, 'ide:x'], { shown: ['gh:0'], kept: ['gh:1'] }), ['gh:2', 'gh:3', 'gh:4']);

  assert.deepEqual(rules.letGo(['ghk:a', 'gh:b', 'gh:c'], { shown: ['gh:c'], kept: ['ghk:a', 'gh:b'], room: 1 }), [
    'gh:b',
  ]);
});

const { fileName, isAttachment, maySave } = rules;

test('a page saves a file for a press of yours: the load it came by, or one on the page just now', () => {
  assert.ok(maySave({ asked: true }, 1e6));
  assert.ok(maySave({ pressedAt: 1e6 - 4000 }, 1e6));
  assert.ok(!maySave({ pressedAt: 1e6 - 6000 }, 1e6));
  assert.ok(!maySave({}, 1e6));
  assert.ok(isAttachment('attachment; filename="a.pdf"'));
  assert.ok(isAttachment(' Attachment'));
  for (const other of ['inline; filename="attachment.pdf"', '', null]) assert.ok(!isAttachment(other));
});

test('a file is named as one in your downloads may be, whatever its page calls it', () => {
  const named = name => fileName(name).join('');

  assert.equal(named('report.pdf'), 'report.pdf');
  assert.deepEqual(fileName('a.b.tar.gz'), ['a.b', '.tar.gz']);
  assert.equal(named('../../.bashrc'), 'bashrc');
  assert.equal(named('/etc/passwd'), 'passwd');
  assert.equal(named('inv\u202eoice\n.pdf'), 'invoice.pdf');
  for (const none of ['', null, '..', '.', ' ']) assert.equal(named(none), 'download');
  assert.ok(new TextEncoder().encode(named(`${'é'.repeat(300)}.pdf`)).length <= 204);
  assert.match(named(`${'x'.repeat(300)}.pdf`), /x\.pdf$/);
});

test('a cookie is a token, printable, and no longer than one may be', () => {
  const good = { name: 'sid', value: 'a b=c', path: '/' };

  assert.ok(rules.cookieOk(good));

  for (const bad of [
    { name: 'a;b' },
    { name: '' },
    { value: 'x;y' },
    { value: 'x\r\ny' },
    { path: 'x' },
    { path: '/a;b' },
    { value: 'x'.repeat(4096) },
    { value: 7 },
  ]) {
    assert.equal(rules.cookieOk({ ...good, ...bad }), false, JSON.stringify(bad).slice(0, 40));
  }
});

test('no key, ticket or token of an address’s is logged', () => {
  assert.equal(rules.redacted('at http://x/?tkn=abc&a=1#ticket=q'), 'at http://x/?tkn=…&a=1#ticket=…');
});

test('a press on a page beside a chat is the board’s key the page itself would make of it', () => {
  const context = vm.createContext({ document: { documentElement: { dataset: { os: 'linux' } } } });

  vm.runInContext(`${read('public/js/linux-keys.js')}\nglobalThis.linuxKey = linuxKey;`, context);

  const codes = new Set([...Array(120)].map((_, index) => rules.codeOf(index)).filter(Boolean));

  assert.ok(codes.has('KeyA') && codes.has('Digit0') && codes.has('ArrowUp') && codes.size > 40);

  for (const code of codes) {
    for (let held = 0; held < 16; held++) {
      const [ctrl, alt, shift, meta] = [1, 2, 4, 8].map(bit => !!(held & bit));

      // on this layout, on others where the place types another letter, a sign, or no Latin one
      for (const key of ['', 'W', 'c', '<', '&', '+', 'я']) {
        const mods = { ctrlKey: ctrl, altKey: alt, shiftKey: shift, metaKey: meta };
        const page = context.linuxKey({ ...mods, key, code, target: null });

        assert.deepEqual(
          rules.macKey({ ctrl, alt, shift, meta, key, code }),
          page && [...page],
          `${code} ${held} ${key}`,
        );
      }
    }
  }
});

test('the keys taken from a page are ones the board answers, and none it answers is left out', () => {
  const src = read('public/js/pickers/launcher.js');

  const answered = name => {
    const [, body] = new RegExp(`^const ${name} = \\{([\\s\\S]*?)\\n?\\};?$`, 'm').exec(src);

    return [...body.matchAll(/(?:^\s*|[{,]\s*|\n\s*)([A-Z][A-Za-z0-9]+):/g)].map(match => match[1]).sort();
  };

  const maps = {
    altcmd: 'HOTKEYS',
    cmd: 'CMDKEYS',
    cmdshift: 'CMDSHIFTKEYS',
    shift: 'SHIFTKEYS',
    ctrlcmd: 'CTRLKEYS',
    ctrlalt: 'CTRLALTKEYS',
  };

  // a page's own: its find and its next match
  const pages = { cmd: ['KeyF', 'KeyG', 'Comma'], cmdshift: ['KeyG'] };

  for (const [mods, name] of Object.entries(maps)) {
    const want = answered(name).filter(code => !pages[mods]?.includes(code));

    assert.deepEqual([...rules.FORWARDED[mods]].sort(), want, name);
  }
});

test('a key the board has no use for now, or VS Code’s own, stays the page’s', () => {
  const press = (code, held) => ({ ctrl: false, alt: false, shift: false, meta: false, code, ...held });
  const both = { ctrl: true, alt: true };

  assert.deepEqual(rules.forwarded(press('KeyK', both)), ['KeyK', 'altcmd']);
  assert.equal(rules.forwarded(press('KeyQ', both)), null);
  assert.equal(rules.forwarded(press('Digit2', { ctrl: true })), null);
  assert.deepEqual(rules.forwarded(press('Digit2', { ctrl: true }), { choices: 2 }), ['Digit2', 'ctrlonly']);
  assert.equal(rules.forwarded(press('Digit3', { ctrl: true }), { choices: 2 }), null);
  assert.equal(rules.forwarded(press('KeyO', { ...both, shift: true })), null);
  assert.deepEqual(rules.forwarded(press('KeyO', { ...both, shift: true }), { tiles: true }), ['KeyT', 'ctrlalt']);
  assert.deepEqual(rules.forwarded(press('Enter', { ...both, shift: true })), ['Enter', 'shift']);
  assert.equal(rules.forwarded(press('Enter', { ...both, shift: true }), { editor: true }), null, 'the editor’s');
  assert.deepEqual(rules.forwarded(press('KeyD', { ctrl: true, shift: true })), ['KeyD', 'cmd']);
  assert.equal(rules.forwarded(press('KeyD', { ctrl: true, shift: true }), { editor: true }), null);
  assert.deepEqual(rules.forwarded(press('KeyW', both), { editor: true }), ['KeyW', 'cmd'], 'VS Code’s tab closes too');

  assert.equal(
    rules.forwarded(press('KeyF', { alt: true, shift: true }), { editor: true }),
    null,
    'VS Code formats by it',
  );
});

test('what wants you, in words', () => {
  assert.equal(rules.wantsSaid(0, 0), 'nothing wants you');
  assert.equal(rules.wantsSaid(2, 1), '2 asking you, 1 new reply');
  assert.equal(rules.wantsSaid(2, 1, true), 'the server isn’t answering');
  assert.equal(rules.waited(0, 60_000), '');
  assert.equal(rules.waited(1000, 20_000), 'just now');
  assert.equal(rules.waited(1, 3 * 3_600_000 + 1), 'waited 3 h');
});

test('a chat’s words are no markup on a desktop that reads it', () => {
  assert.equal(rules.asMarkup('if a < b && c: <img src="x">'), 'if a &lt; b &amp;&amp; c: &lt;img src="x"&gt;');
  assert.equal(rules.asMarkup('&lt;'), '&amp;lt;');
});

test('an alert is over once its reply is read or its question answered, and one on something still so stays', () => {
  const { alertOver } = rules;

  for (const kind of ['reply', 'back']) {
    assert.ok(alertOver(kind, { read: true }));
    assert.ok(!alertOver(kind, { answered: true }));
  }

  assert.ok(alertOver('needs-input', { answered: true }));
  assert.ok(!alertOver('needs-input', { read: true }), 'a chat that begins to ask takes its own question back');

  for (const kind of ['pr', 'moved', 'lunch', 'plugin', 'unsent', 'loop']) {
    assert.ok(!alertOver(kind, { read: true, answered: true }), kind);
  }
});

test('what an alert’s button did not do is said by its name', () => {
  const buttons = [
    { kind: 'reply', yes: true, sessionId: 'a' },
    { kind: 'needs-input', sessionId: 'a' },
    { kind: 'lunch' },
  ];

  for (const [, what] of buttons.flatMap(rules.alertButtons)) {
    if (what !== 'lunch-menus') assert.notEqual(rules.notDone(what), 'Not done', what); // that one opens the window
  }

  assert.equal(rules.notDone('act:x'), 'Not done');
});

test('an alert’s buttons: a yes only where a yes answers, no tick on a question, three at most', () => {
  const words = alert => rules.alertButtons({ sessionId: 'x', ...alert }).map(([label]) => label);

  assert.deepEqual(words({ kind: 'reply' }), ['Done', 'In an hour']);
  assert.deepEqual(words({ kind: 'reply', yes: true }), ['Yes', 'Done', 'In an hour']);
  assert.deepEqual(words({ kind: 'needs-input', yes: true }), ['Mute this chat']);
  assert.deepEqual(words({ kind: 'unsent' }), []);
  assert.deepEqual(words({ kind: 'reply', sessionId: '' }), []);

  assert.deepEqual(
    rules.alertButtons({ kind: 'plugin', actions: [1, 2, 3, 4].map(id => ({ id, title: `t${id}` })) }).length,
    3,
  );
});
