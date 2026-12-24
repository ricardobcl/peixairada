#!/usr/bin/env node
// A stand-in for macOS's `open` (2026-12-24: a Slack link in Slack's app): its arguments to FAKE_MACOPEN_LOG, a line
// each time, and nothing opened. FAKE_MACOPEN_LOG.no says the app is not there, in `open`'s own words.
import { appendFileSync, existsSync } from 'node:fs';

const log = process.env.FAKE_MACOPEN_LOG;

if (log) appendFileSync(log, `${JSON.stringify(process.argv.slice(2))}\n`);

if (log && existsSync(`${log}.no`)) {
  process.stderr.write(`Unable to find application named '${process.argv[3]}'\n`);
  process.exit(1);
}
