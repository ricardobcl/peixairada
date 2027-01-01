#!/usr/bin/env node
// A stand-in for xdg-open. Handed a page of the board's own (a tab with the key's ticket): the address it goes on to is
// written to FAKE_OPEN_LOG, a line each, and its arguments to FAKE_OPEN_LOG.argv. Handed an address: its arguments to
// FAKE_MACOPEN_LOG, as fakemacopen.mjs does. Nothing is opened.
import { appendFileSync, readFileSync, statSync } from 'node:fs';

const [what] = process.argv.slice(2);
const argv = `${JSON.stringify(process.argv.slice(2))}\n`;

if (/^https?:/.test(what)) {
  if (process.env.FAKE_MACOPEN_LOG) appendFileSync(process.env.FAKE_MACOPEN_LOG, argv);
} else if (process.env.FAKE_OPEN_LOG) {
  const url = /http-equiv="refresh" content="0;url=([^"]*)"/.exec(readFileSync(what, 'utf8'))?.[1] ?? '';
  const mode = (statSync(what).mode & 0o777).toString(8);

  appendFileSync(`${process.env.FAKE_OPEN_LOG}.mode`, `${mode}\n`);
  appendFileSync(`${process.env.FAKE_OPEN_LOG}.argv`, argv); // before the URL: that is the line a test waits on
  appendFileSync(process.env.FAKE_OPEN_LOG, `${url.replace(/&amp;/g, '&')}\n`);
}
