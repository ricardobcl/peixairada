// The window looks at the server every five seconds for as long as it is open: what a look opens, it closes. Left to the
// garbage collector, which an idle window hardly runs, one file a look came to the 1024 a program may have open in an
// hour and a half, and it could draw no more.
import assert from 'node:assert/strict';
import { readdirSync, readlinkSync } from 'node:fs';

/** How many times each file on disk is open. */
function open(pid) {
  const counts = new Map();

  for (const fd of readdirSync(`/proc/${pid}/fd`)) {
    try {
      const path = readlinkSync(`/proc/${pid}/fd/${fd}`);

      // …nor GLib's memory monitor's: one for each level it warns at, for good, where the kernel tells
      if (/^\/(?!memfd:|dmabuf:|dev\/dri\/|sys\/fs\/cgroup\/.*\/memory\.pressure$)/.test(path)) {
        counts.set(path, (counts.get(path) ?? 0) + 1);
      }
    } catch {
      // closed since the folder was read
    }
  }

  return counts;
}

export default async function ({ app, page, wait }) {
  const most = new Map();

  const look = () => {
    for (const [path, count] of open(app.pid)) most.set(path, Math.max(count, most.get(path) ?? 0));
  };

  await wait('the list', () => page('!!document.querySelector("#slist > .card")'));

  // the most at any time: here the collector does run now and then, and would hide it from a look at the end
  for (const end = Date.now() + 11_000; Date.now() < end; await new Promise(resolve => setTimeout(resolve, 200))) {
    look();
  }

  assert.deepEqual(
    [...most].filter(([, count]) => count > 2),
    [],
    'files open over and over',
  );
}
