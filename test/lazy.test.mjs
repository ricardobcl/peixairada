// The modules the page imports only when it needs them (GET /lazy/<name>.js, public/lazy/): open without the board's key,
// since an import can send none, so nothing but a module by its plain name may be read there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { startTestServer } from '../lib/testserver.mjs';

/** A path asked as it is written (fetch would straighten it): the status, the head, the body. */
const ask = (srv, path, headers = {}) =>
  new Promise((resolve, reject) => {
    const outgoing = request({ host: '127.0.0.1', port: srv.port, path, headers }, incoming => {
      let body = '';

      incoming.setEncoding('utf8').on('data', chunk => (body += chunk));
      incoming.on('end', () => resolve({ status: incoming.statusCode, headers: incoming.headers, body }));
    });

    outgoing.on('error', reject);
    outgoing.end();
  });

test(
  'a module is served to an import with no key, fresh each time, and nothing else is',
  { timeout: 30_000 },
  async () => {
    const srv = await startTestServer();

    try {
      const fish = await ask(srv, '/lazy/fish.js');

      assert.equal(fish.status, 200);
      assert.match(fish.headers['content-type'], /^application\/javascript/);
      assert.equal(fish.headers['cache-control'], 'no-store', "a reload has the working tree's");
      assert.equal(fish.body, readFileSync(new URL('../public/lazy/fish.js', import.meta.url), 'utf8'));
      assert.equal((await ask(srv, '/lazy/nothing.js')).status, 404, 'no such module');

      const keyed = { 'x-peix-key': srv.key };

      for (const path of [
        '/lazy/',
        '/lazy/tsconfig.json', // in that folder, and no module
        '/lazy/.fish.js',
        '/lazy/fish.min.js',
        '/lazy/js/fish.js',
        '/lazy/../page.d.ts',
        '/lazy/../../server.mjs',
        '/lazy/%2e%2e/%2e%2e/package.json',
        '/lazy/..%2f..%2fserver.mjs',
        '/lazy/..%2fjs%2fkey.js',
        '/lazy/fish.js%00.json',
      ]) {
        assert.equal((await ask(srv, path)).status, 401, `${path} wants the key`);
        assert.equal((await ask(srv, path, keyed)).status, 404, `${path} is nothing, with it`);
      }
    } finally {
      await srv.stop();
    }
  },
);
