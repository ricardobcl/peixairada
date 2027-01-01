// The session bus, as much of D-Bus as a notification takes: a method called and answered, a signal heard, over one
// connection kept open. Not a program run for each (notify-send, gdbus): what an alert says would be in its arguments,
// every account's to read (/proc/<pid>/cmdline) for as long as it waits to be pressed.
// The wire is the D-Bus specification's, little-endian: dbus.freedesktop.org/doc/dbus-specification.html
import { connect } from 'node:net';

const MESSAGE_MAX = 1 << 20; // far over anything asked for here; what claims more is no message to wait for
const ANSWER_MS = 10_000;

const ALIGN = { y: 1, g: 1, v: 1, b: 4, u: 4, i: 4, s: 4, o: 4, a: 4, '(': 8, '{': 8 };
const [CALL, RETURN, ERROR, SIGNAL] = [1, 2, 3, 4];
const FIELD = { path: 1, interface: 2, member: 3, error: 4, replyTo: 5, destination: 6, sender: 7, signature: 8 };
const FIELD_TYPE = { path: 'o', signature: 'g', replyTo: 'u' }; // the others are strings
const FIELD_NAME = Object.fromEntries(Object.entries(FIELD).map(([name, code]) => [code, name]));

/** The first whole type of a signature: `a{sv}` of `a{sv}i`. */
function firstType(signature) {
  if (signature[0] === 'a') return `a${firstType(signature.slice(1))}`;
  if (signature[0] !== '(' && signature[0] !== '{') return signature[0];
  let depth = 0;

  for (let at = 0; at < signature.length; at++) {
    if ('({'.includes(signature[at])) depth++;
    if (')}'.includes(signature[at]) && !--depth) return signature.slice(0, at + 1);
  }

  throw new Error(`no whole type in ${signature}`);
}

function typesOf(signature) {
  const types = [];

  for (let rest = signature; rest; rest = rest.slice(types.at(-1).length)) types.push(firstType(rest));
  return types;
}

/** `values` as the signature says, from an offset that is a multiple of 8. A variant is `[type, value]`, a dictionary a
 *  list of pairs. Pure. */
export function pack(signature, values) {
  const parts = [];
  let size = 0;

  const put = buffer => {
    parts.push(buffer);
    size += buffer.length;
  };

  const pad = to => put(Buffer.alloc((to - (size % to)) % to));

  const number = value => {
    const word = Buffer.alloc(4);

    word.writeUInt32LE(value >>> 0);
    put(word);
  };

  const write = (type, value) => {
    pad(ALIGN[type[0]]);

    if (type === 'y') put(Buffer.from([value]));
    else if ('bui'.includes(type)) number(Number(value));
    else if (type === 's' || type === 'o') {
      const text = Buffer.from(String(value).replaceAll('\0', ''));

      number(text.length);
      put(text);
      put(Buffer.alloc(1));
    } else if (type === 'g') put(Buffer.from([value.length, ...Buffer.from(value), 0]));
    else if (type === 'v') {
      write('g', value[0]);
      write(value[0], value[1]);
    } else if (type[0] === 'a') {
      const length = Buffer.alloc(4);

      put(length);
      pad(ALIGN[type[1]]);
      const from = size;

      for (const one of value) write(type.slice(1), one);
      length.writeUInt32LE(size - from);
    } else typesOf(type.slice(1, -1)).forEach((inner, index) => write(inner, value[index]));
  };

  typesOf(signature).forEach((type, index) => write(type, values[index]));
  return Buffer.concat(parts);
}

/** What `pack` wrote, read back; a throw when it is not that. Pure. */
export function unpack(signature, buffer) {
  let at = 0;

  const read = type => {
    at += (ALIGN[type[0]] - (at % ALIGN[type[0]])) % ALIGN[type[0]];
    if (type === 'y') return buffer.readUInt8(at++);

    if (type === 'g') {
      const length = buffer.readUInt8(at);

      at += length + 2;
      if (at > buffer.length) throw new Error('a signature past the end');
      return buffer.toString('latin1', at - length - 1, at - 1);
    }

    if (type === 'v') return read(firstType(read('g')));
    if (type[0] === '(' || type[0] === '{') return typesOf(type.slice(1, -1)).map(read);
    const word = type === 'i' ? buffer.readInt32LE(at) : buffer.readUInt32LE(at);

    at += 4;
    if (type === 'b') return !!word;
    if (type === 'u' || type === 'i') return word;
    if (type !== 's' && type !== 'o' && type[0] !== 'a') throw new Error(`a type not read here: ${type}`);
    if (at + word > buffer.length) throw new Error('a length past the end');

    if (type[0] !== 'a') {
      at += word + 1;
      return buffer.toString('utf8', at - word - 1, at - 1);
    }

    const inner = type.slice(1);
    const list = [];

    at += (ALIGN[inner[0]] - (at % ALIGN[inner[0]])) % ALIGN[inner[0]];
    for (const end = at + word; at < end;) list.push(read(inner));
    return list;
  };

  return typesOf(signature).map(read);
}

/** A message. `head` has its type, serial, fields by name (FIELD) and the signature of its `body`. Pure. */
export function message({ type, serial, ...fields }, body = []) {
  const packed = fields.signature ? pack(fields.signature, body) : Buffer.alloc(0);

  const named = Object.entries(fields)
    .filter(([, value]) => value)
    .map(([name, value]) => [FIELD[name], [FIELD_TYPE[name] || 's', value]]);

  const head = pack('yyyyuua(yv)', ['l'.charCodeAt(0), type, 0, 1, packed.length, serial, named]);

  return Buffer.concat([head, Buffer.alloc((8 - (head.length % 8)) % 8), packed]);
}

/** The first message of `buffer`, `{size, type, serial, …fields, body}`, or null while it is not all there. Pure.
 *  @returns {Record<string, any> | null} */
export function readMessage(buffer) {
  if (buffer.length < 16) return null;
  if (buffer[0] !== 'l'.charCodeAt(0)) throw new Error('a message not little-endian');
  const fieldsEnd = 16 + buffer.readUInt32LE(12);
  const from = fieldsEnd + ((8 - (fieldsEnd % 8)) % 8);
  const size = from + buffer.readUInt32LE(4);

  if (size > MESSAGE_MAX) throw new Error('a message too long');
  if (buffer.length < size) return null;
  const [, type, , , , serial, fields] = unpack('yyyyuua(yv)', buffer.subarray(0, fieldsEnd));
  const named = Object.fromEntries(fields.map(([code, value]) => [FIELD_NAME[code], value]));

  return { size, type, serial, ...named, body: unpack(named.signature || '', buffer.subarray(from, size)) };
}

/** Where the session bus listens, off its address, or null: only a socket is a bus to us. Pure. */
export function busSocket(env = process.env) {
  const address = env.DBUS_SESSION_BUS_ADDRESS || (env.XDG_RUNTIME_DIR ? `unix:path=${env.XDG_RUNTIME_DIR}/bus` : '');

  for (const one of address.split(';')) {
    const [, kind, where] = /^unix:(?:.*,)?(path|abstract)=([^,]+)/.exec(one) || [];

    if (where) return (kind === 'abstract' ? '\0' : '') + decodeURIComponent(where);
  }

  return null;
}

/** A connection to the bus: `call(where, member, signature, values)` answers with what the method returned, `where` its
 *  `{destination, path, interface}`. `heard(signal)` has each signal, `gone()` the end. */
export async function openBus({ heard, gone, socket: path = busSocket() }) {
  if (!path) throw new Error('no session bus here');
  const socket = connect(path);
  const asked = new Map(); // a call's serial → whose answer it is
  let serial = 0;
  let got = Buffer.alloc(0);
  let begun = false;
  let ended = false;

  const end = error => {
    if (ended) return;
    ended = true;
    socket.destroy();
    for (const { fail } of asked.values()) fail(error);
    asked.clear();
    gone();
  };

  const take = said => {
    if (said.type === SIGNAL) return heard(said);
    const one = asked.get(said.replyTo);

    if (!one) return;
    asked.delete(said.replyTo);
    if (said.type === RETURN) one.done(said.body);
    else if (said.type === ERROR) one.fail(new Error(said.error)); // its name: the words may be the alert's
  };

  const call = (where, member, signature = '', values = []) =>
    new Promise((done, fail) => {
      if (ended) return fail(new Error('the bus is gone'));
      const mine = ++serial;

      const late = setTimeout(() => {
        asked.delete(mine);
        fail(new Error('no answer'));
      }, ANSWER_MS);

      const settle = then => value => {
        clearTimeout(late);
        then(value);
      };

      asked.set(mine, { done: settle(done), fail: settle(fail) });
      socket.write(message({ type: CALL, serial: mine, ...where, member, signature }, values));
    });

  // who we are is the socket's to say (EXTERNAL): the bus checks the user id against the one the kernel gives it
  const ready = new Promise((/** @type {(value?: any) => void} */ done, fail) => {
    socket.on('error', error => {
      fail(error);
      end(error);
    });

    socket.on('close', () => {
      fail(new Error('the bus is gone'));
      end(new Error('the bus is gone'));
    });

    socket.on('data', data => {
      got = Buffer.concat([got, data]);

      try {
        if (!begun) {
          const line = got.indexOf('\r\n');

          if (line < 0) return;
          if (!got.subarray(0, line).toString('latin1').startsWith('OK ')) throw new Error('the bus refused us');
          got = got.subarray(line + 2);
          begun = true;
          socket.write('BEGIN\r\n');
          done();
        }

        for (let next; (next = readMessage(got));) {
          got = got.subarray(next.size);
          take(next);
        }
      } catch (error) {
        fail(error);
        end(error);
      }
    });
  });

  socket.write(`\0AUTH EXTERNAL ${Buffer.from(String(process.getuid())).toString('hex')}\r\n`);
  await ready;
  const BUS = { destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus' };

  try {
    await call(BUS, 'Hello');
  } catch (error) {
    end(error); // no half of a connection is left open
    throw error;
  }

  return { call, listen: rule => call(BUS, 'AddMatch', 's', [rule]) };
}
