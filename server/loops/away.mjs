// Whether you are away from the Mac (2026-12-14): the system's own idle time — no key pressed, nothing moved — read
// off IOKit with ioreg, at most every AWAY_READ_MS. Asking while you're out (the `asker` loop) reads it, and a reply the
// Mac's sleep cut off, which goes on once you are back (pickup.mjs).
import { execFile } from 'node:child_process';
import { findBin } from '../bins.mjs';

export const AWAY_MS = Number(process.env.AWAY_MS || 10 * 60_000); // idle this long is away
const AWAY_READ_MS = 20_000;
const seen = { at: 0, idleMs: 0, read: 0 }; // when it was asked, what it said, and when that was so

/** The Mac's idle time in ms as last read, a fresh read due when it is `old`: NaN when it cannot be read. */
export function idleMs(now = Date.now(), old = AWAY_READ_MS) {
  if (now - seen.at > old) {
    seen.at = now;
    const ioreg = findBin('ioreg', 'whether you are away from the Mac goes unknown');

    if (!ioreg) seen.idleMs = NaN;
    else {
      execFile(ioreg, ['-c', 'IOHIDSystem', '-d', '4', '-r', '-k', 'HIDIdleTime'], { timeout: 5000 }, (error, out) => {
        const ns = !error && /"HIDIdleTime"\s*=\s*(\d+)/.exec(String(out))?.[1];

        seen.idleMs = ns ? Number(BigInt(ns) / 1_000_000n) : NaN;
        seen.read = Date.now();
      });
    }
  }

  return seen.idleMs;
}

/** Away: idle for AWAY_MS or more, as last read. */
export const away = (now = Date.now()) => idleMs(now) >= AWAY_MS;

/** Whether somebody has touched the Mac since `at`, by a read made after it; true where it cannot be read. */
export function touchedSince(at) {
  const idle = idleMs(Date.now(), 2000);

  return Number.isNaN(idle) || (seen.read > at && seen.read - idle > at);
}
