// xterm's graphemes addon, loaded whole (2026-12-24). It carries its table as base64 and, in Node, decodes it with
// Buffer.from, then reads the table's head at the start of the buffer's memory. A small Buffer is a slice of a pool that
// many share, so what it read there was whatever stood first: another's bytes, a "Data error" as it loaded now and then
// (three thousand bytes are small since Node made the pool 64 KB), and the holder on xterm's engine gone as it started.
// With no pool while it loads, its table is a buffer of its own. A page has no Buffer, and never had this.
let loaded = null;

const load = async () => {
  const pool = Buffer.poolSize;

  Buffer.poolSize = 0;

  try {
    const namespace = await import('@xterm/addon-unicode-graphemes');

    return namespace.default ?? namespace;
  } finally {
    Buffer.poolSize = pool;
  }
};

/** @returns {Promise<typeof import('@xterm/addon-unicode-graphemes')>} */
export const graphemes = () => (loaded ||= load());
