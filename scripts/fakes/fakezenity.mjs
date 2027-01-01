#!/usr/bin/env node
// A stand-in for zenity's question, answered as fakeopen.mjs answers a Mac's dialog: its words to FAKE_OPEN_LOG.dialogs,
// a dialog a line; Cancel when FAKE_OPEN_LOG.answer says so, `Hold` leaves it up till the file says another, else its
// other button. Its arguments to FAKE_OPEN_LOG.zenity.
import { appendFileSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const log = process.env.FAKE_OPEN_LOG;
const words = (args.find(arg => arg.startsWith('--text=')) || '').slice('--text='.length);

const answer = () => {
  try {
    return readFileSync(`${log}.answer`, 'utf8').trim();
  } catch {
    return ''; // no answer named: the dialog's own button
  }
};

if (log) {
  appendFileSync(`${log}.zenity`, `${JSON.stringify(args)}\n`);
  appendFileSync(`${log}.dialogs`, `${words.split('\n').join(' / ')}\n`);
}

while (answer() === 'Hold') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
process.exit(answer() === 'Cancel' ? 1 : 0);
