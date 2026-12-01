#!/usr/bin/env node
// The tab's icon from the app's (2026-12-01): public/favicon.ico, the .icns's own images at 16, 32, 64, 128 and 256 px —
// the app draws a bolder fish below 48 px (mac/icon/MakeIcon.swift), so a tab shows what the Mac shows at its size.
// An .ico of PNG payloads: a header, an entry of 16 bytes per image, then the images. Run again after the icon changes:
//   node scripts/favicon.mjs [path/to.icns]   (mac/icon/peixAIrada.icns once build.sh made it, else the installed app's)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUILT = join(ROOT, 'mac', 'icon', 'peixAIrada.icns');
const INSTALLED = '/Applications/peixAIrada.app/Contents/Resources/AppIcon.icns';
const source = process.argv[2] || (existsSync(BUILT) ? BUILT : INSTALLED);

const SIZES = {
  16: 'icon_16x16.png',
  32: 'icon_32x32.png',
  64: 'icon_32x32@2x.png',
  128: 'icon_128x128.png',
  256: 'icon_256x256.png',
};

const work = mkdtempSync(join(tmpdir(), 'favicon-'));

try {
  const iconset = join(work, 'icon.iconset');

  execFileSync('/usr/bin/iconutil', ['-c', 'iconset', source, '-o', iconset]);

  const images = Object.entries(SIZES).map(([size, name]) => ({
    size: Number(size),
    data: readFileSync(join(iconset, name)),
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

  const out = join(ROOT, 'public', 'favicon.ico');

  writeFileSync(out, Buffer.concat([head, ...images.map(image => image.data)]));
  console.log(`${out}: ${images.length} images from ${source}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
