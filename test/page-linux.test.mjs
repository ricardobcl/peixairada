// The page as a Linux serves it (lib/page-linux.mjs): it says of every key what presses it there (public/js/linux-keys.js),
// says nothing only a Mac has, and is a script still.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { linuxPage, keyWord, PHRASES } from '../lib/page-linux.mjs';
import { readPage } from '../lib/page.mjs';

const mac = readPage();
const page = linuxPage(mac);

const scripts = html =>
  [...html.matchAll(/<script(?![^>]*src=)([^>]*)>([\s\S]*?)<\/script>/g)].filter(
    ([, attrs]) => !/type="(?!module)/.test(attrs) && !/type="module"/.test(attrs),
  );

/** What a line says, its comments aside. */
const said = html =>
  html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map(line => line.replace(/(^|[\s;{}),])\/\/ .*$/, '$1'))
    .join('\n');

test('every phrase of a Mac’s is in the page, and gone from Linux’s', () => {
  for (const [phrase, here] of PHRASES) {
    assert.ok(mac.includes(phrase), `not in the page any more: ${phrase}`);
    if (here) assert.ok(page.includes(linuxPage(here)), here);
  }

  const left = said(page.replace(/ data-kw="[^"]*"/g, '')) // the words a search finds a setting by
    .split('\n')
    .filter(line => /[⌘⌥⌃⇧]|\bMac\b|macOS|Touch ID|keychain\b(?!'|: )/u.test(line))
    .map(line => line.trim().slice(0, 160));

  assert.deepEqual(left, []);
});

test('it compiles, each script of it, and its root says the system', () => {
  assert.match(page, /^<!doctype html>\n<html data-os="linux" /);
  const blocks = scripts(page);

  assert.equal(blocks.length, scripts(mac).length);
  assert.ok(blocks.length > 1);
  for (const [, , text] of blocks) assert.doesNotThrow(() => new vm.Script(text));
});

test('keyWord: as a Linux says them', () => {
  for (const [glyphs, key, word] of [
    ['⌥⌘', 'N', 'Ctrl+Alt+N'],
    ['⌥⌘', '↑↓', 'Alt+Shift+↑↓'],
    ['⌥⌘⇧', '←→', 'Ctrl+Shift+←→'],
    ['⌥⌘⇧', 'T', 'Ctrl+Alt+Shift+H'],
    ['⌘', '+', 'Ctrl+Shift++'],
    ['⌘', 'T', 'Ctrl+Alt+Shift+T'],
    ['⌘', 'W', 'Ctrl+Alt+W'],
    ['⌘', 'F', 'Ctrl+Shift+F'],
    ['⇧⌘', 'F', 'Alt+Shift+F'],
    ['⌘', '⏎', 'Ctrl+⏎'],
    ['⌃⌘', '←→', 'Ctrl+Alt+[ ]'],
    ['⌥⌘', '⏎', 'Ctrl+Alt+⏎'],
    ['⌃⌥⌘', 'T', 'Ctrl+Alt+Shift+O'],
    ['⌥⌘⇧', '⏎', 'Ctrl+Alt+Shift+⏎'],
    ['⌃', '1', 'Ctrl+1'],
    ['⌥', '', 'Alt'],
    ['⇧', '⏎', 'Shift+⏎'],
  ]) {
    assert.equal(keyWord(glyphs, key), word, glyphs + key);
  }
});

test('a key the page names is the one it hears: every row of KEYS, its word pressed', () => {
  const heard = vm.runInNewContext(
    `${readFileSync(new URL('../public/js/linux-keys.js', import.meta.url), 'utf8')}\nlinuxKey`,
    { document: { documentElement: { dataset: { os: 'linux' } } } },
  );

  const table = html => {
    const from = html.indexOf('const KEYS = [');

    return vm.runInNewContext(`(${html.slice(from + 'const KEYS = '.length, html.indexOf('\n];', from) + 2)})`);
  };

  const CODES = {
    '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight', '⏎': 'Enter', ',': 'Comma',
    '[': 'BracketLeft', ']': 'BracketRight', '=': 'Equal', '−': 'Minus',
  }; // prettier-ignore

  const KINDS = {
    altcmd: 'alt',
    cmd: 'cmd',
    cmdshift: 'cmdshift',
    shift: 'shift',
    ctrlcmd: 'ctrl',
    ctrlalt: 'ctrlalt',
  };

  const seen = new Map();
  let presses = 0;

  for (const [word, , does, , codes] of table(page)) {
    if (!codes.length || codes[0].startsWith('ctrlonly:')) continue;

    const got = word.split(' ').flatMap((part, at, parts) => {
      const mods = /^(?:(?:Ctrl|Alt|Shift)\+)*/.exec(part)[0] || /^(?:(?:Ctrl|Alt|Shift)\+)*/.exec(parts[at - 1])[0];

      return [...part.slice(part.startsWith(mods) ? mods.length : 0)].map(glyph => {
        const code = CODES[glyph] || (/\d/.test(glyph) ? `Digit${glyph}` : `Key${glyph}`);
        const press = `${mods}${code}`;

        assert.ok(!seen.has(press), `${press} is two keys: ${does}`);
        seen.set(press, does);
        presses++;

        const key = heard({
          ctrlKey: mods.includes('Ctrl'),
          altKey: mods.includes('Alt'),
          shiftKey: mods.includes('Shift'),
          metaKey: false,
          code,
        });

        return key && `${KINDS[key[0]]}:${key[1]}`;
      });
    });

    // the changes' other key, ⌥⌘D, is a Dock's on a Mac: the row's words say it, its keys do not
    assert.deepEqual(got, does.startsWith('what it changed') ? [codes[0]] : [...codes], `${word}: ${does}`);
  }

  assert.ok(presses > 40, `${presses} pressed`);
});

test('with Shift a letter is the one the layout types, and what is none goes by its place', () => {
  const heard = vm.runInNewContext(
    `${readFileSync(new URL('../public/js/linux-keys.js', import.meta.url), 'utf8')}\nlinuxKey`,
    { document: { documentElement: { dataset: { os: 'linux' } } } },
  );

  const code = (place, key, mods) => heard({ code: place, key, ...mods })?.[1];
  const ctrl = { ctrlKey: true, shiftKey: true };

  assert.equal(code('Semicolon', 'M', ctrl), 'KeyM', 'AZERTY');
  assert.equal(code('KeyY', 'F', { altKey: true, shiftKey: true }), 'KeyF', 'Dvorak');
  assert.equal(code('KeyW', '<', ctrl), 'Comma', 'Dvorak’s comma is no W');
  assert.equal(code('Comma', 'W', ctrl), undefined, 'and its Ctrl+Shift+W is the browser’s');
  assert.equal(code('KeyM', '?', ctrl), '', 'AZERTY has no letter there');
  assert.equal(code('Equal', '+', ctrl), 'Equal');
  assert.equal(code('Digit1', '!', ctrl), 'Digit1');
  assert.equal(code('Comma', 'Б', ctrl), 'Comma', 'no letter of these: by its place');
  assert.equal(code('KeyZ', 'w', { ctrlKey: true, altKey: true }), 'KeyZ', 'Ctrl+Alt by its place, as ⌥⌘');
});

test('⌥⌘W has no row of its own, and a key put in as the page draws it keeps its plus', () => {
  assert.equal(page.match(/'close the tab the keys are in/g).length, 1);
  assert.ok(page.includes(' · Ctrl+${at}'), 'a choice’s digit');
  assert.doesNotMatch(said(page), /(Ctrl|Alt|Shift)\$\{/);
});

test('a pattern of the page’s keys is one of Linux’s, not of their letters', () => {
  assert.doesNotMatch(page, /\[[^\]\n]*(Ctrl|Shift)\+[^\]\n]*\][+*?]/, 'a class of glyphs put as words');
  const keys = vm.runInNewContext(/FISH_KEYS = (.*);/.exec(page)[1]);

  assert.deepEqual(
    [...'Ctrl+Alt+G goes to the next, Ctrl+Shift++ is larger, F11 fills it; Alter nothing. Shift alone.'.match(keys)],
    ['Ctrl+Alt+G', 'Ctrl+Shift++', 'F11', 'Shift'],
  );
});

test('the size’s keys, by the character or the place a layout has them at', () => {
  const read = file => readFileSync(new URL(`../public/js/${file}`, import.meta.url), 'utf8');
  const [, body] = /(function zoomStep[\s\S]*?\n\})/.exec(read('zoom.js'));

  const step = (os, key, code) =>
    vm.runInNewContext(`${read('linux-keys.js')}\n${body}\nzoomStep`, {
      document: { documentElement: { dataset: { os } } },
    })({ key, code });

  for (const [os, key, code, way] of [
    ['linux', '+', 'Equal', 0.1], // US
    ['linux', '*', 'BracketRight', 0.1], // German, Spanish, Italian
    ['linux', '*', 'BracketLeft', 0.1], // Portuguese
    ['linux', '?', 'Minus', 0.1], // Swedish
    ['linux', '_', 'Slash', -0.1], // German, Swedish
    ['linux', '_', 'Minus', -0.1], // US
    ['linux', '=', 'Digit0', 0], // German
    ['linux', '*', 'Digit8', null], // US
    ['linux', '}', 'BracketRight', null],
    ['', '+', 'Equal', 0.1],
    ['', '*', 'BracketRight', null],
    ['', '0', 'Digit0', 0],
  ]) {
    assert.equal(step(os, key, code), way, `${os} ${key} ${code}`);
  }
});

test('a click with Ctrl goes where a ⌘-click does', () => {
  const read = file => readFileSync(new URL(`../public/js/${file}`, import.meta.url), 'utf8');

  for (const [os, key, way] of [
    ['linux', 'ctrlKey', 'behind'],
    ['linux', 'altKey', 'out'],
    ['linux', '', 'beside'],
    ['', 'metaKey', 'behind'],
    ['', 'ctrlKey', 'beside'],
  ]) {
    class MouseEvent {}

    const context = { document: { documentElement: { dataset: { os } } }, MouseEvent, window: {} };
    const wayOf = vm.runInNewContext(`${read('linux-keys.js')}\n${read('chat/click.js')}\nwayOf`, context);

    assert.equal(wayOf(Object.assign(new MouseEvent(), { [key]: true })), way, `${os} ${key}`);
  }
});

test('no key is one GNOME or a browser keeps', () => {
  const kept = ['Ctrl+Alt+Shift+R', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Ctrl+Shift+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+N'];

  assert.ok(!/Ctrl\+Alt\+(Shift\+)?[←→↑↓]/.test(said(page)), 'Ctrl+Alt and an arrow is a workspace’s');
  for (const key of kept) assert.ok(!said(page).includes(key), key);
});
