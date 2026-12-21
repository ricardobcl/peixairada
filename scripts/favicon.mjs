#!/usr/bin/env node
// The tab's icon from one of the app's (2026-12-01): public/icon/<name>.ico, the .icns's own images at 16, 32, 128 and
// 256 px, the sizes actool draws. An .ico of PNG payloads: a header, an entry of 16 bytes per image, then the images. Run
// by mac/icon/compile.sh after an icon changes:
//   node scripts/favicon.mjs <name>
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ICONS } from '../lib/app-icon.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const name = process.argv[2];

if (!APP_ICONS.includes(name)) throw new Error(`which icon? ${APP_ICONS.join(', ')}`);
const source = join(ROOT, 'mac', 'icon', name, 'AppIcon.icns');

const SIZES = {
  16: 'icon_16x16.png',
  32: 'icon_16x16@2x.png',
  128: 'icon_128x128.png',
  256: 'icon_128x128@2x.png',
};

const work = mkdtempSync(join(tmpdir(), 'favicon-'));

try {
  const iconset = join(work, 'icon.iconset');

  execFileSync('/usr/bin/iconutil', ['-c', 'iconset', source, '-o', iconset]);

  const images = Object.entries(SIZES).map(([size, file]) => ({
    size: Number(size),
    data: readFileSync(join(iconset, file)),
  }));

  const head = Buffer.alloc(6 + 16 * images.length);

  head.writeUInt16LE(1, 2); // an icon, not a cursor
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;

  images.forEach(({ size, data }, index) => {
    const at = 6 + 16 * index;

    head.writeUInt8(size % 256, at); // 0 is 256
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4); // planes
    head.writeUInt16LE(32, at + 6); // bits a pixel
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });

  const out = join(ROOT, 'public', 'icon', `${name}.ico`);

  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.concat([head, ...images.map(image => image.data)]));
  console.log(`${out}: ${images.length} images from ${source}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
