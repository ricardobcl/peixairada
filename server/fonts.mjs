// The files behind a font family (2026-12-12; Settings › Terminal › Font). WebKit's canvas resolves the system's fonts
// alone, and xterm measures its cell on a canvas — drawn on the GPU, its glyphs too —, so the page registers a picked
// font's files as a web font, which a canvas does resolve (loadTermFont, public/js/settings/term-font.js). They are
// looked for in the folders fonts are installed in, by the names each file gives itself; nothing that does not parse as a
// font, or does not answer to the name asked for, is ever read out.
import { open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { IS_MAC } from '../lib/platform.mjs';

const INSTALLED = IS_MAC
  ? [join(homedir(), 'Library', 'Fonts'), '/Library/Fonts']
  : [
      join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'fonts'),
      join(homedir(), '.fonts'),
      '/usr/local/share/fonts',
      '/usr/share/fonts',
    ];

const FONT_DIRS = (process.env.FONT_DIRS || INSTALLED.join(':')).split(':').filter(Boolean);

const FONT_FILE = /\.(ttf|otf|ttc|otc)$/i;
const FLAVORS = new Set(['\x00\x01\x00\x00', 'OTTO', 'true']); // TrueType's outlines, PostScript's, Apple's old tag
const TABLE_MAX = 2 ** 20; // of a table read for what it says: the names, the weight, the axes
const FACE_MAX = 64 * 2 ** 20; // of a face sent; the Nerd Fonts' are 2–3 MB

const FAMILY_IDS = [1, 16]; // the family, and its typographic one when the first is cut to four styles
const FACE_IDS = [4, 6]; // the face's full name and its PostScript one, which a page's font-family takes too

const called = name => String(name).trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * @typedef {object} FontTable
 * @property {string} tag
 * @property {number} sum
 * @property {number} at
 * @property {number} length
 */

/**
 * @typedef {object} FontFaceFile
 * @property {string} path
 * @property {string} flavor
 * @property {FontTable[]} tables
 * @property {Set<string>} families
 * @property {Set<string>} names
 * @property {number} width
 * @property {boolean} italic
 * @property {[number, number]} weight
 */

/** `length` bytes of an open file at `at`; short of them, not a font. */
async function bytesAt(file, at, length) {
  const { bytesRead, buffer } = await file.read(Buffer.alloc(length), 0, length, at);

  if (bytesRead !== length) throw new Error('cut short');
  return buffer;
}

/** The names a `name` table holds under `ids`, as called() writes them. */
function namesIn(table, ids) {
  const out = new Set();
  const strings = table.readUInt16BE(4);

  for (let index = 0; index < table.readUInt16BE(2); index++) {
    const at = 6 + index * 12;

    if (!ids.includes(table.readUInt16BE(at + 6))) continue;
    const from = strings + table.readUInt16BE(at + 10);
    const bytes = Buffer.from(table.subarray(from, from + table.readUInt16BE(at + 8)));

    // the Mac's platform writes a byte a character, Unicode's and Windows' two, the high one first
    out.add(
      called(table.readUInt16BE(at) === 1 ? bytes.toString('latin1') : new TextDecoder('utf-16be').decode(bytes)),
    );
  }

  out.delete('');
  return out;
}

/** The weights a variable font's `wght` axis runs between, or null. */
function weightAxis(table) {
  const axes = table.readUInt16BE(4);

  for (let index = 0; index < table.readUInt16BE(8); index++) {
    const at = axes + index * table.readUInt16BE(10);

    if (table.toString('latin1', at, at + 4) === 'wght') {
      return [Math.round(table.readInt32BE(at + 4) / 65536), Math.round(table.readInt32BE(at + 12) / 65536)];
    }
  }

  return null;
}

/** The face whose table directory is at `at`. @returns {Promise<FontFaceFile>} */
async function faceAt(file, path, at, size) {
  const head = await bytesAt(file, at, 12);
  const flavor = head.toString('latin1', 0, 4);

  if (!FLAVORS.has(flavor)) throw new Error('not a font');
  const count = head.readUInt16BE(4);
  const directory = await bytesAt(file, at + 12, count * 16);

  const tables = Array.from({ length: count }, (_, index) => ({
    tag: directory.toString('latin1', index * 16, index * 16 + 4),
    sum: directory.readUInt32BE(index * 16 + 4),
    at: directory.readUInt32BE(index * 16 + 8),
    length: directory.readUInt32BE(index * 16 + 12),
  }));

  const read = tag => {
    const table = tables.find(entry => entry.tag === tag);

    if (!table) return null;
    if (table.length > TABLE_MAX || table.at + table.length > size) throw new Error(`a ${tag} table out of its file`);
    return bytesAt(file, table.at, table.length);
  };

  const name = await read('name');
  const os2 = await read('OS/2');
  const axes = await read('fvar');

  if (!name) throw new Error('no names');
  const weight = os2 ? os2.readUInt16BE(4) : 400;

  return {
    path,
    flavor,
    tables,
    families: namesIn(name, FAMILY_IDS),
    names: namesIn(name, FACE_IDS),
    width: os2 ? os2.readUInt16BE(6) : 5,
    italic: !!os2 && (os2.readUInt16BE(62) & 1) === 1,
    weight: /** @type {[number, number]} */ ((axes && weightAxis(axes)) || [weight, weight]),
  };
}

/** Every face in a file: one, or a collection's. Anything that does not read as a font has none. */
async function facesIn(path) {
  const file = await open(path);

  try {
    const { size } = await file.stat();
    const head = await bytesAt(file, 0, 12);

    if (head.toString('latin1', 0, 4) !== 'ttcf') return [await faceAt(file, path, 0, size)];
    const offsets = await bytesAt(file, 12, Math.min(head.readUInt32BE(8), 256) * 4);
    const faces = [];

    for (let at = 0; at < offsets.length; at += 4) {
      faces.push(await faceAt(file, path, offsets.readUInt32BE(at), size));
    }

    return faces;
  } catch {
    return []; // not a font, or one broken: no family of it to find
  } finally {
    await file.close();
  }
}

/** The font files in the folders, the user's own first. */
async function fontFiles() {
  const out = [];

  for (const dir of FONT_DIRS) {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []); // a folder not there has none

    for (const entry of entries) {
      if (!entry.isDirectory() && FONT_FILE.test(entry.name)) out.push(join(entry.parentPath, entry.name));
    }
  }

  return out;
}

/** The faces a terminal writes in, of the ones a name answers to: the regular and the bold, upright and italic, each the
 *  nearest weight there is. No bold of its own, and none is sent: the page thickens the regular, as it slants one with no
 *  italic. */
function terminalFaces(faces) {
  const out = [];

  for (const italic of [false, true]) {
    for (const want of [400, 700]) {
      const off = face => Math.max(face.weight[0] - want, want - face.weight[1], 0);

      const [nearest] = faces
        .filter(face => face.italic === italic && (want === 400 || face.weight[1] >= 600))
        .sort((one, two) => Math.abs(one.width - 5) - Math.abs(two.width - 5) || off(one) - off(two));

      if (nearest && !out.includes(nearest)) out.push(nearest);
    }
  }

  return out;
}

/** The faces of the family of this name, or the one face whose own name it is; none, []. */
export async function fontFaces(name) {
  const want = called(name);

  if (!want) return [];
  const found = [];
  const paths = await fontFiles();

  // a few dozen files open at a time: a folder of fonts holds hundreds
  for (let index = 0; index < paths.length; index += 32) {
    const read = await Promise.all(paths.slice(index, index + 32).map(path => facesIn(path).catch(() => []))); // one gone meanwhile, or unreadable

    found.push(...read.flat());
  }

  const family = found.filter(face => face.families.has(want));

  return family.length ? terminalFaces(family) : found.filter(face => face.names.has(want)).slice(0, 1);
}

/** One font's bytes put together from its tables. */
export function sfnt(flavor, tables) {
  const power = Math.floor(Math.log2(tables.length));
  const head = Buffer.alloc(12 + tables.length * 16);
  const body = [];
  let at = head.length;

  head.write(flavor, 0, 'latin1');
  head.writeUInt16BE(tables.length, 4);
  head.writeUInt16BE(2 ** power * 16, 6);
  head.writeUInt16BE(power, 8);
  head.writeUInt16BE(tables.length * 16 - 2 ** power * 16, 10);

  for (const [index, { tag, sum, data }] of tables.entries()) {
    const entry = 12 + index * 16;

    head.write(tag, entry, 'latin1');
    head.writeUInt32BE(sum, entry + 4);
    head.writeUInt32BE(at, entry + 8);
    head.writeUInt32BE(data.length, entry + 12);
    body.push(data, Buffer.alloc(-data.length & 3));
    at += data.length + (-data.length & 3);
  }

  return Buffer.concat([head, ...body]);
}

/** A face as a file of its own: its tables alone, so one out of a collection stands by itself. */
export async function fontBytes(face) {
  if (face.tables.reduce((total, table) => total + table.length, 0) > FACE_MAX) throw new Error('too large a font');
  const file = await open(face.path);

  try {
    const tables = [];

    for (const table of face.tables) tables.push({ ...table, data: await bytesAt(file, table.at, table.length) });
    return sfnt(face.flavor, tables);
  } finally {
    await file.close();
  }
}
