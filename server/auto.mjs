// What the board does by itself, without a loop of yours to write (2026-12-23): the setup's `auto`, shaped here — no
// state, no I/O. Each part is one habit: `looks`, a chat that waits on somebody looks again when its PR moves
// (waits.mjs). A key never set is the default, worked out when asked (autoOf).
const WORDS_MAX = 400;

export const LOOKS_ID = 'looks'; // its runs' loop id (loops/store.mjs), so the limits every loop obeys hold it too
export const DEFAULT_LOOKS = { on: true, words: 'check again', perDay: 40 };

const plain = value => value && typeof value === 'object' && !Array.isArray(value);

/** Words the board types for you: one line of them, or '' for none. */
export const wordsOf = text =>
  String(typeof text === 'string' ? text : '')
    .replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, WORDS_MAX);

const CLEAN = {
  looks(value) {
    const out = {};

    if ('on' in value) out.on = value.on === true;
    if ('words' in value) out.words = wordsOf(value.words) || DEFAULT_LOOKS.words;

    if ('perDay' in value) {
      if (!Number.isInteger(value.perDay) || value.perDay < 1 || value.perDay > 500) return 'perDay: 1 to 500';
      out.perDay = value.perDay;
    }

    return out;
  },
};

/** The setup's `auto`, from the file or a PUT: `{ auto }` with the habits given, or `{ error }` when `strict`. */
export function cleanAuto(value, strict = false) {
  if (!plain(value)) return strict ? { error: 'auto: expected {looks?}' } : { auto: {} };
  const auto = {};

  for (const [name, clean] of Object.entries(CLEAN)) {
    if (!(name in value)) continue;
    const cleaned = plain(value[name]) ? clean(value[name]) : 'expected an object';

    if (typeof cleaned !== 'string') auto[name] = cleaned;
    else if (strict) return { error: `auto.${name}.${cleaned}` };
  }

  return { auto };
}

/** Every habit as it stands, the setup's over the defaults. */
export const autoOf = setup => ({ looks: { ...DEFAULT_LOOKS, ...setup.auto?.looks } });
