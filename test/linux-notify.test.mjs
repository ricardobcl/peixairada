// A notification on a Linux desktop (server/linux/notify.mjs) and the wire it goes by (bus.mjs), against a session bus
// that is a socket of the test's own: nothing is shown on the desktop this runs on.
import './env.mjs'; // first: the server's modules read where its state lives as they are imported
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ON_LINUX, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const { busSocket, message, openBus, pack, readMessage, unpack } = await import('../server/linux/bus.mjs');
const { notifyValues } = await import('../server/linux/notify.mjs');
const FAKES = fileURLToPath(new URL('../scripts/fakes/', import.meta.url));
const NAME = 'org.freedesktop.Notifications';

/** A session bus with a desktop on it: `shown`, each Notify's values; `say(member, signature, values)`, a signal to all. */
async function fakeBus(ctx) {
  const path = join(tmpDir('peix-bus-'), 'bus');
  const shown = [];
  const calls = [];
  const sockets = new Set();
  /** @type {any} */
  let bus = null;

  const server = createServer(socket => {
    let got = Buffer.alloc(0);
    let begun = false;

    sockets.add(socket);
    socket.on('error', () => {}); // the board under test ended first
    socket.on('close', () => sockets.delete(socket));

    socket.on('data', data => {
      got = Buffer.concat([got, data]);

      if (!begun) {
        const text = got.toString('latin1');

        if (/^\0AUTH EXTERNAL [0-9a-f]+\r\n$/.test(text)) {
          got = Buffer.alloc(0);
          socket.write('OK 0123456789abcdef\r\n');
        }

        if (!text.startsWith('BEGIN\r\n')) return;
        got = got.subarray(7);
        begun = true;
      }

      for (let said; (said = readMessage(got));) {
        got = got.subarray(said.size);
        calls.push(said.member);
        const reply = { type: 2, serial: calls.length, replyTo: said.serial };

        if (said.member === 'Hello') socket.write(message({ ...reply, signature: 's' }, [':1.7']));
        else if (said.member === 'Notify' && bus.refuse) {
          bus.refuse = false;
          socket.write(message({ ...reply, type: 3, error: 'org.acme.TooMany' }));
        } else if (said.member === 'Notify') {
          shown.push(said.body);
          socket.write(message({ ...reply, signature: 'u' }, [shown.length]));
        } else if (said.member === 'Refused') socket.write(message({ ...reply, type: 3, error: 'org.acme.No' }));
        else socket.write(message(reply));
      }
    });
  });

  server.listen(path);
  await once(server, 'listening');

  ctx.after(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });

  const say = (member, signature, values) => {
    for (const socket of sockets) {
      socket.write(message({ type: 4, serial: 99, path: '/x', interface: NAME, member, signature }, values));
    }
  };

  const drop = () => {
    for (const socket of sockets) socket.destroy();
  };

  bus = { path, address: `unix:path=${path}`, shown, calls, say, drop, refuse: false };

  return bus;
}

test('pack: the bytes are D-Bus’s, padded where it pads, and read back as they were', () => {
  assert.equal(pack('yu', [7, 1]).toString('hex'), '0700000001000000');
  assert.equal(pack('s', ['hé']).toString('hex'), '0300000068c3a900');
  assert.equal(pack('a{sv}', [[]]).toString('hex'), '0000000000000000', 'an empty list still pads to what it holds');
  assert.equal(pack('as', [['a', 'b']]).toString('hex'), '0e000000010000006100000001000000' + '6200');

  const signature = 'susssasa{sv}i';
  const values = notifyValues('t', 'sub', 'body');

  assert.deepEqual(unpack(signature, pack(signature, values)), [
    ...values.slice(0, 6),
    [
      ['desktop-entry', 'net.peixairada.Board'],
      ['category', 'im.received'],
    ],
    -1,
  ]);
});

test('readMessage: waits for the whole of one; a length nobody would send, or one past the end, is a throw', () => {
  const whole = message({ type: 4, serial: 3, path: '/a', interface: 'b.c', member: 'D', signature: 'us' }, [5, 'x']);

  for (let size = 0; size < whole.length; size++) assert.equal(readMessage(whole.subarray(0, size)), null, `${size}`);
  const read = readMessage(Buffer.concat([whole, whole]));

  assert.equal(read.size, whole.length);
  assert.deepEqual([read.path, read.interface, read.member, read.body], ['/a', 'b.c', 'D', [5, 'x']]);

  const huge = Buffer.from(whole);

  huge.writeUInt32LE(0x7fffffff, 4);
  assert.throws(() => readMessage(huge), /too long/);
  assert.throws(() => unpack('s', Buffer.from('ffffff0061', 'hex')), /past the end/);
  assert.throws(() => readMessage(Buffer.from('B'.padEnd(16, '\0'))), /little-endian/);
});

test('busSocket: the address’s socket, else the one of the user’s runtime folder', () => {
  assert.equal(busSocket({ DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1/bus,guid=ab' }), '/run/user/1/bus');
  assert.equal(busSocket({ DBUS_SESSION_BUS_ADDRESS: 'unix:guid=ab,path=/tmp/a%20b' }), '/tmp/a b');
  assert.equal(busSocket({ DBUS_SESSION_BUS_ADDRESS: 'tcp:host=x;unix:abstract=/tmp/q' }), '\0/tmp/q');
  assert.equal(busSocket({ XDG_RUNTIME_DIR: '/run/user/7' }), '/run/user/7/bus');
  assert.equal(busSocket({ DBUS_SESSION_BUS_ADDRESS: 'tcp:host=x' }), null);
  assert.equal(busSocket({}), null);
});

test('openBus: an error is the call’s, by its name; the bus gone fails what is asked and says so', async ctx => {
  const bus = await fakeBus(ctx);
  let gone = 0;
  const mine = await openBus({ heard: () => {}, gone: () => gone++, socket: bus.path });
  const where = { destination: 'org.acme', path: '/', interface: 'org.acme' };

  await assert.rejects(mine.call(where, 'Refused'), /^Error: org\.acme\.No$/);
  bus.drop();
  await waitFor(() => gone === 1, { what: 'the end said' });
  await assert.rejects(mine.call(where, 'Anything'), /gone/);

  await assert.rejects(
    openBus({ heard: () => {}, gone: () => {}, socket: join(tmpDir('peix-bus-'), 'none') }),
    /ENOENT/,
  );
});

test('notifyValues: a stranger’s markup is words', () => {
  const values = notifyValues('--help', 'sub', '<a href="https://evil.example">x</a> & y');

  assert.equal(values[3], '--help');
  assert.equal(values[4], 'sub\n&lt;a href="https://evil.example"&gt;x&lt;/a&gt; &amp; y');
});

test(
  'an alert is the desktop’s once, a press opens the board, and a tab that shows its own has it alone',
  ON_LINUX,
  async ctx => {
    const bus = await fakeBus(ctx);
    const opened = join(tmpDir('peix-opened-'), 'urls');

    const srv = await startTestServer({
      env: {
        NOTIFY: 'native',
        DBUS_SESSION_BUS_ADDRESS: bus.address,
        XDG_OPEN_BIN: join(FAKES, 'fakexdgopen.mjs'),
        FAKE_MACOPEN_LOG: opened,
      },
    });

    ctx.after(() => srv.stop());
    const alert = () => srv.api('api/test-notify', { method: 'POST' });

    await alert();
    await waitFor(() => bus.shown.length === 1, { what: 'the first shown' });
    assert.equal(bus.shown[0][3], 'peixAIrada');

    bus.say('ActionInvoked', 'us', [77, 'default']); // another program's notification
    bus.say('ActivationToken', 'us', [1, 'leave-1']);
    bus.say('ActionInvoked', 'us', [1, 'default']);
    await waitFor(() => existsSync(opened), { what: 'the board opened' });
    assert.deepEqual(readFileSync(opened, 'utf8').trim().split('\n'), [JSON.stringify([`${srv.url}#`])]);

    // one refused is that one's: the connection, and the presses it hears, stay
    bus.refuse = true;
    await alert();
    await waitFor(() => !bus.refuse, { what: 'one refused' });
    await alert();
    await waitFor(() => bus.shown.length === 2, { what: 'the one after it' });
    assert.equal(bus.calls.filter(member => member === 'Hello').length, 1, 'on the same connection');

    // a desktop that went and came back: the next alert finds it
    bus.drop();

    await waitFor(
      async () => {
        await alert();
        return bus.shown.length >= 3;
      },
      { what: 'shown on the new connection' },
    );

    const stop = new AbortController();
    const settled = () => new Promise(done => setTimeout(done, 400));

    await fetch(`${srv.url}events?key=${srv.key}&banners=1`, { signal: stop.signal });
    await settled(); // the last of those above
    const before = bus.shown.length;

    await alert();
    await settled();
    assert.equal(bus.shown.length, before, 'the tab’s own');
    stop.abort();

    await waitFor(
      async () => {
        await alert();
        return bus.shown.length > before;
      },
      { what: 'the desktop’s again, the tab gone' },
    );
  },
);
