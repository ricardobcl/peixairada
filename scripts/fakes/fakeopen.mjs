#!/usr/bin/env node
// A stand-in for the osascript that opens a tab with the key (2026-10-16 as `open`; osascript since 2026-11-06, the URL
// on its stdin as `open location "…"`, never an argument): the URL it would open in this Mac's browser is written to
// FAKE_OPEN_LOG, a line each, its own arguments to FAKE_OPEN_LOG.argv, and nothing is opened. A plugin's dialog is
// answered below.
import { appendFileSync, readFileSync } from 'node:fs';

let script = '';

process.stdin.setEncoding('utf8');

process.stdin.on('data', chunk => {
  script += chunk;
});

process.stdin.on('end', () => {
  // the Mac's dialog for a plugin (2026-12-19, askMac): its words to FAKE_OPEN_LOG.dialogs, a dialog a line; Cancel
  // pressed when FAKE_OPEN_LOG.answer says `Cancel` — as osascript says it, error -128 —, else its other button
  const dialog = /display dialog (.*) with title/.exec(script);

  if (dialog) {
    const words = [...dialog[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(match => match[1]).join(' / ');
    const ok = /buttons \{"Cancel", "([^"]*)"\}/.exec(script)?.[1] ?? '';
    let press = ok;

    try {
      if (readFileSync(`${process.env.FAKE_OPEN_LOG}.answer`, 'utf8').trim() === 'Cancel') press = 'Cancel';
    } catch {
      // no answer named: the dialog's own button
    }

    if (process.env.FAKE_OPEN_LOG) appendFileSync(`${process.env.FAKE_OPEN_LOG}.dialogs`, `${words}\n`);

    if (press === 'Cancel') {
      process.stderr.write('execution error: User canceled. (-128)\n');
      process.exit(1);
    }

    process.stdout.write(`${press}\n`);
    return;
  }

  const url = (() => {
    try {
      return JSON.parse(/^open location (".*")\s*$/m.exec(script)?.[1] ?? '""');
    } catch {
      return '';
    }
  })();

  if (process.env.FAKE_OPEN_LOG) {
    // its arguments first: the URL is the line a test waits on, and a test reads them once it is there
    appendFileSync(`${process.env.FAKE_OPEN_LOG}.argv`, `${JSON.stringify(process.argv.slice(2))}\n`);
    appendFileSync(process.env.FAKE_OPEN_LOG, `${url}\n`);
  }
});
