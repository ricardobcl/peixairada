// Font files for what reads a family's files (server/fonts.mjs): one in name alone, and a real one under another name.
import { readFileSync } from 'node:fs';
import { sfnt } from '../../server/fonts.mjs';

/** A `name` table: {nameID: text}, as Windows writes it, or the Mac (`mac`). */
function nameTable(names, mac = false) {
  const entries = Object.entries(names).map(([id, text]) => ({
    id: Number(id),
    bytes: mac ? Buffer.from(text, 'latin1') : Buffer.from(text, 'utf16le').swap16(),
  }));

  const head = Buffer.alloc(6 + entries.length * 12);
  let at = 0;

  head.writeUInt16BE(entries.length, 2);
  head.writeUInt16BE(head.length, 4);

  for (const [index, { id, bytes }] of entries.entries()) {
    const fields = mac ? [1, 0, 0] : [3, 1, 0x409];

    for (const [field, value] of [...fields, id, bytes.length, at].entries()) {
      head.writeUInt16BE(value, 6 + index * 12 + field * 2);
    }

    at += bytes.length;
  }

  return Buffer.concat([head, ...entries.map(entry => entry.bytes)]);
}

const table = (tag, data) => ({ tag, sum: 0, data });

/** The tables of a font that has names, a weight and a slant, and no glyph. `axis`: a variable one's weights. */
export function fakeTables(names, { weight = 400, width = 5, italic = false, axis = null, mac = false } = {}) {
  const os2 = Buffer.alloc(78);
  const fvar = Buffer.alloc(36);

  os2.writeUInt16BE(weight, 4);
  os2.writeUInt16BE(width, 6);
  os2.writeUInt16BE(italic ? 1 : 0, 62);

  if (axis) {
    for (const [at, value] of /** @type {[number, number][]} */ ([
      [4, 16],
      [8, 1],
      [10, 20],
    ])) {
      fvar.writeUInt16BE(value, at);
    }

    fvar.write('wght', 16, 'latin1');
    fvar.writeInt32BE(axis[0] * 65536, 20);
    fvar.writeInt32BE(axis[0] * 65536, 24);
    fvar.writeInt32BE(axis[1] * 65536, 28);
  }

  return [table('OS/2', os2), ...(axis ? [table('fvar', fvar)] : []), table('name', nameTable(names, mac))];
}

export const fakeFont = (names, opts) => sfnt('\x00\x01\x00\x00', fakeTables(names, opts));

/** Several fonts in one file, as a .ttc holds them: their table directories one after the other, each pointing into the
 *  whole file. */
export function fakeCollection(fonts) {
  const head = Buffer.alloc(12 + fonts.length * 4);
  let at = head.length;

  head.write('ttcf', 0, 'latin1');
  head.writeUInt32BE(0x00010000, 4);
  head.writeUInt32BE(fonts.length, 8);

  const moved = fonts.map((font, index) => {
    const copy = Buffer.from(font);

    head.writeUInt32BE(at, 12 + index * 4);

    for (let entry = 0; entry < copy.readUInt16BE(4); entry++) {
      const offset = 12 + entry * 16 + 8;

      copy.writeUInt32BE(copy.readUInt32BE(offset) + at, offset);
    }

    at += copy.length;
    return copy;
  });

  return Buffer.concat([head, ...moved]);
}

/** A .ttf of this computer's under a family name no computer has, its every measure `scale` times as large. */
export function renamedFont(path, family, scale = 1) {
  const bytes = readFileSync(path);

  const tables = Array.from({ length: bytes.readUInt16BE(4) }, (_, index) => {
    const at = 12 + index * 16;
    const from = bytes.readUInt32BE(at + 8);

    return table(
      bytes.toString('latin1', at, at + 4),
      Buffer.from(bytes.subarray(from, from + bytes.readUInt32BE(at + 12))),
    );
  });

  const head = tables.find(entry => entry.tag === 'head').data;

  head.writeUInt16BE(Math.round(head.readUInt16BE(18) / scale), 18); // unitsPerEm: fewer to the em, larger glyphs

  tables.find(entry => entry.tag === 'name').data = nameTable({
    1: family,
    2: 'Regular',
    4: family,
    6: family.replace(/\W/g, ''),
  });

  return sfnt(bytes.toString('latin1', 0, 4), tables);
}
