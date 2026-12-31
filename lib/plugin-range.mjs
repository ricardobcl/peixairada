// The plugin APIs this board has (2026-12-21). A plugin's `api` is the least it needs: the board loads one written for
// any from PLUGIN_API_MIN up to PLUGIN_API. **A hook added or widened moves PLUGIN_API alone** — what was written before
// it runs as it did —; one removed, or that breaks a plugin written for an older API, moves PLUGIN_API_MIN too, past the
// last one it breaks. Alone in a file of its own, a line each, so a board can read a newer board's from its commit
// before taking it (rangeOf; server/update.mjs says which plugins here it would leave out).
// The minimum is 3, the first with the hooks as they are (2026-12-19): 4 to 13 added to it and took nothing away — the
// example plugin as each of them had it still passes its scenario —, and 1 and 2, on a branch never released, had
// another page's half. It stays 3 through 1.x (docs/GUIDE.md, What 1.x keeps): what goes meanwhile is of API 10 or later.
export const PLUGIN_API = 13;
export const PLUGIN_API_MIN = 3;
export const RANGE_FILE = 'lib/plugin-range.mjs';

/** What this file says as another commit has it: {min, max}, or null for a board from before it. */
export function rangeOf(text) {
  const read = name => Number(new RegExp(`^export const ${name} = (\\d+);`, 'm').exec(text)?.[1]);
  const [min, max] = [read('PLUGIN_API_MIN'), read('PLUGIN_API')];

  return min && max ? { min, max } : null;
}

/** Why a plugin asking for `api` does not load on a board with these, or null. */
export function apiWhy(api, { min, max } = { min: PLUGIN_API_MIN, max: PLUGIN_API }) {
  if (!Number.isInteger(api) || api < 1) return 'plugin.json: api must be the plugin API it needs, a whole number';
  if (api > max) return `needs a newer board: it asks for the plugin API ${api}, this one has ${max}`;
  if (api < min) return `written for the plugin API ${api}, which this board no longer has (${min} to ${max})`;
  return null;
}
