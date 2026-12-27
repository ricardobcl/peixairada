// What the board does by itself, without a loop of yours to write (2026-12-23): the setup's `auto`, shaped here — no
// state, no I/O. Each part is one habit: `looks`, a chat that waits on somebody looks again when its PR moves
// (waits.mjs), off until you turn it on (each look is a turn of your plan's); `pickup`, a reply the Mac's sleep or a lost connection cut off goes on (pickup.mjs); `early`, a PR asked of you is read before you open it (prs/early.mjs); `paste`, the words a
// link pasted on the list goes with (paste.mjs); `always`, your standing yeses
// (loops/outbox.mjs). A key never set is the default, worked out when asked (autoOf).
import { EFFORTS } from './loops/goals/kinds.mjs';

const WORDS_MAX = 400;

export const LOOKS_ID = 'looks';
export const KEEPS_ID = 'keeps'; // the looks of the chats that keep going (keep/keeps.mjs) // its runs' loop id (loops/store.mjs), so the limits every loop obeys hold it too
export const LOOKS_LINE = 95; // …but the usage line: a look is one short turn, and Friday's PRs move too
export const DEFAULT_LOOKS = { on: false, only: '', words: 'check again', perDay: 40 };

export const PICKUP_ID = 'pickup'; // its runs' loop id
export const DEFAULT_PICKUP = { on: true };

export const DEFAULT_PASTE = { pr: 'review', slack: 'check, and draft a reply' };
export const DEFAULT_EARLY = { on: false, since: '', effort: 'xhigh', perDay: 10 };

const WHAT = ['changes', 'comment', 'approve', 'push']; // what a standing yes lets the board send (loops/outbox.mjs)
const WHERE = /^[\w.-]{1,100}(?:\/[\w.-]{1,100}(?:#[1-9]\d{0,9})?)?$/; // an org, a repo of it, a PR of that
const HOLD_MAX = 24 * 60;

const ISO_MAX = 40;
const plain = value => value && typeof value === 'object' && !Array.isArray(value);

/** Since when a habit is off, for its sentence in Loops; nothing for one that is on. */
const offOf = value => (typeof value.offAt === 'string' && value.offAt ? { offAt: value.offAt.slice(0, ISO_MAX) } : {});

/** Words the board types for you: one line of them, or '' for none. */
export const wordsOf = text =>
  String(typeof text === 'string' ? text : '')
    .replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, WORDS_MAX);

const perDayOf = value => (Number.isInteger(value) && value >= 1 && value <= 500 ? value : null);

const CLEAN = {
  paste: value =>
    Object.fromEntries(
      Object.keys(DEFAULT_PASTE)
        .filter(kind => kind in value)
        .map(kind => [kind, wordsOf(value[kind]) || DEFAULT_PASTE[kind]]),
    ),

  early(value) {
    const out = {};

    if ('on' in value) out.on = value.on === true;
    if (out.on === false) Object.assign(out, offOf(value));
    if ('since' in value) out.since = typeof value.since === 'string' ? value.since.slice(0, 40) : '';

    if ('effort' in value) {
      if (!EFFORTS.includes(value.effort)) return `effort: ${EFFORTS.join(', ')}`;
      out.effort = value.effort;
    }

    if ('perDay' in value) {
      if (!perDayOf(value.perDay)) return 'perDay: 1 to 500';
      out.perDay = value.perDay;
    }

    return out;
  },

  pickup: value => ({ ...('on' in value && { on: value.on === true }), ...(value.on === false && offOf(value)) }),

  looks(value) {
    const out = {};

    if ('on' in value) out.on = value.on === true;
    if (out.on === false) Object.assign(out, offOf(value));
    if ('only' in value) out.only = value.only === 'pinned' ? 'pinned' : ''; // the chats it is for: every one, or yours pinned
    if ('words' in value) out.words = wordsOf(value.words) || DEFAULT_LOOKS.words;

    if ('perDay' in value) {
      if (!perDayOf(value.perDay)) return 'perDay: 1 to 500';
      out.perDay = value.perDay;
    }

    return out;
  },
};

/** A standing yes: `{ rule }`, or `{ error }` for what is none. One given in a chat (`chats`) answers chats alone, and
 *  one given to a loop or in the PRs place never does. */
export function cleanRule(value) {
  const { what, where, hold = 5, id, since, on } = plain(value) ? value : {};

  if (!WHAT.includes(what)) return { error: `what: ${WHAT.join(', ')}` };
  if (typeof where !== 'string' || !WHERE.test(where)) return { error: 'where: an org, a repo or a PR' };
  if (!Number.isInteger(hold) || hold < 1 || hold > HOLD_MAX) return { error: `hold: 1 to ${HOLD_MAX} minutes` };

  return {
    rule: {
      id: /^always-[\w-]{1,40}$/.test(id) ? id : `always-${what}-${where.replace(/[^\w-]/g, '-')}`.slice(0, 47),
      what,
      where,
      hold,
      ...(value.chats === true && { chats: true }),
      ...(typeof since === 'string' && { since: since.slice(0, ISO_MAX) }),
      ...(on === false && { on: false, ...offOf(value) }),
    },
  };
}

/** The setup's `auto`, from the file or a PUT: `{ auto }` with the habits given, or `{ error }` when `strict`. */
export function cleanAuto(value, strict = false) {
  if (!plain(value)) return strict ? { error: 'auto: expected an object' } : { auto: {} };
  const auto = {};

  for (const [name, clean] of Object.entries(CLEAN)) {
    if (!(name in value)) continue;
    const cleaned = plain(value[name]) ? clean(value[name]) : 'expected an object';

    if (typeof cleaned !== 'string') auto[name] = cleaned;
    else if (strict) return { error: `auto.${name}.${cleaned}` };
  }

  if ('always' in value) {
    const cleaned = (Array.isArray(value.always) ? value.always : []).map(cleanRule);
    const wrong = Array.isArray(value.always) ? cleaned.find(one => one.error)?.error : 'expected a list';

    if (strict && wrong) return { error: `auto.always: ${wrong}` };
    auto.always = cleaned.map(one => one.rule).filter(Boolean);
  }

  return { auto };
}

/** Your standing yeses, those switched off too (`on: false`: such a thing asks). */
export const alwaysOf = setup => setup.auto?.always || [];

/** Every habit as it stands, the setup's over the defaults. */
export const autoOf = setup => ({
  looks: { ...DEFAULT_LOOKS, ...setup.auto?.looks },
  pickup: { ...DEFAULT_PICKUP, ...setup.auto?.pickup },
  early: { ...DEFAULT_EARLY, ...setup.auto?.early },
  paste: { ...DEFAULT_PASTE, ...setup.auto?.paste },
  always: alwaysOf(setup),
});
