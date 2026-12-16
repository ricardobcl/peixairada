// The goat (2026-12-16): Ronaldo's road to 1,000 official goals, for the status bar. Read from the Wikipedia article's
// Career statistics — the club table's *Career total* and the senior national team's *Total*, the goals each row's last
// figure, the sum the official count the trackers give —, two small asks of MediaWiki's API (the sections, then that
// one's wikitext). Asked only by a page whose bar shows the goat, and then at most every GOAT_EVERY_MS: an answer is
// kept, so every page and every ask in between gets it. A failed read keeps the last count, says why, and is not tried
// again for GOAT_RETRY_MS. GOAT_API points it elsewhere (a test server's: nowhere; scripts/fakes/fakewiki.mjs).
const GOAT_API = process.env.GOAT_API || 'https://en.wikipedia.org/w/api.php';
const GOAT_PAGE = 'Cristiano_Ronaldo';

export const GOAT_EVERY_MS = Number(process.env.GOAT_EVERY_MS ?? 30 * 60_000);
export const GOAT_RETRY_MS = Number(process.env.GOAT_RETRY_MS ?? 5 * 60_000);

// what a read may say and still be Ronaldo's count: below it, a table read wrong (the youth teams', a season's)
const GOAT_LEAST = 900;
const GOAT_MOST = 1500;

const goat = { goals: null, club: null, country: null, at: null, error: null, tried: 0 };
let reading = null;

/** A wikitable's rows, each `{raw, cells}`: a cell's text with its references, templates and attributes
 *  (`colspan=2|`) gone, a link its words. */
function tableRows(table) {
  return table.split(/^\|-.*$/m).map(raw => {
    let text = raw.replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '');

    for (let before = ''; before !== text;) {
      before = text;
      text = text.replace(/\{\{[^{}]*\}\}/g, ''); // the innermost first, till none is left
    }

    text = text.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1');

    const cells = text
      .split('\n')
      .filter(line => /^[|!]/.test(line) && !/^\|[+}]/.test(line))
      .flatMap(line => line.slice(1).split(/!!|\|\|/))
      .map(cell => cell.split('|').pop().trim());

    return { raw, cells };
  });
}

/** A row's goals: its last figure (`1,117` is 1117). */
const goalsOf = row => {
  const figure = row?.cells.findLast(cell => /^\d{1,3}(,\d{3})+$|^\d+$/.test(cell));

  return figure === undefined ? null : Number(figure.replace(/,/g, ''));
};

/** His goals as the article's Career statistics say them, `{goals, club, country}`, or null where it reads otherwise. */
export function goalsIn(wikitext) {
  const tables = [...String(wikitext).matchAll(/^\{\|[\s\S]*?^\|\}/gm)].map(match => match[0]);
  const clubs = tables.find(table => /^\|\+.*\bclub\b/im.test(table));
  const nation = tables.find(table => /^\|\+.*\bnational team\b/im.test(table));

  if (!clubs || !nation) return null;
  const club = goalsOf(tableRows(clubs).find(row => row.cells[0] === 'Career total'));

  // the senior team's rows (its link: no under-21's, no U23's) end in its own Total, before the youth teams' sum
  const rows = tableRows(nation);
  const senior = rows.findIndex(row => /\[\[[^\]|]* national football team[|\]]/.test(row.raw));
  const country = senior < 0 ? null : goalsOf(rows.slice(senior).find(row => row.cells[0] === 'Total'));

  if (!club || !country || club + country < GOAT_LEAST || club + country > GOAT_MOST) return null;
  return { goals: club + country, club, country };
}

async function wiki(params) {
  const url = new URL(GOAT_API);
  const all = { action: 'parse', page: GOAT_PAGE, redirects: '1', format: 'json', formatversion: '2', ...params };

  for (const [name, value] of Object.entries(all)) url.searchParams.set(name, value);

  const response = await fetch(url, {
    headers: { 'user-agent': 'peixAIrada (a status bar)', accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) throw new Error(`Wikipedia: HTTP ${response.status}`);
  const body = await response.json();

  if (body?.error) throw new Error(`Wikipedia: ${body.error.info || body.error.code}`);
  if (!body?.parse) throw new Error('Wikipedia: an answer with no page');
  return body.parse;
}

async function goatRead() {
  goat.tried = Date.now();

  try {
    const index = (await wiki({ prop: 'sections' })).sections?.find(section =>
      /^career statistics$/i.test(section.line),
    )?.index;

    if (!index) throw new Error('the article has no Career statistics now');
    const read = goalsIn((await wiki({ prop: 'wikitext', section: index })).wikitext);

    if (!read) throw new Error("the article's tables read differently now");
    Object.assign(goat, read, { at: Date.now(), error: null });
  } catch (error) {
    const why =
      error.name === 'TimeoutError'
        ? 'Wikipedia: no answer'
        : error.cause
          ? `Wikipedia: unreachable (${error.cause.code || error.cause.message})` // fetch's own "fetch failed" says nothing
          : error.message;

    if (why !== goat.error) console.error('[peixairada] goat:', why);
    goat.error = why;
  }
}

const goatState = () => ({
  goals: goat.goals,
  club: goat.club,
  country: goat.country,
  at: goat.at,
  error: goat.error,
});

/** The count as last read, read again first when it is due: awaited only while there is none yet to answer with. */
export async function goatNow() {
  const now = Date.now();

  if (!reading && now - (goat.at || 0) >= GOAT_EVERY_MS && now - goat.tried >= GOAT_RETRY_MS) {
    reading = goatRead().finally(() => {
      reading = null;
    });
  }

  if (reading && goat.goals === null) await reading;
  return goatState();
}
