// ---- one plugin asks another (API 9, 2026-12-22: the hook `offers`, handle.ask('<plugin>:<name>', args)) -------------
// `offers: {name(args, {from})}`: what a plugin does for whoever asks — `from` the asker's name —, its answer or a
// promise of it. What goes over and what comes back is plain JSON, copied, so neither holds the other's objects. A
// plugin or an offer that is not on the board is a rejection in words, as is what the offer threw: for the asker to say.
const OFFER_NAME = /^[a-zA-Z][\w-]{0,39}$/;

/** A copy of what one plugin hands another, or a place: plain JSON, nothing for nothing. */
function extPlain(what, value) {
  if (value === undefined) return undefined;

  try {
    const text = JSON.stringify(value);

    return text === undefined ? undefined : JSON.parse(text);
  } catch (error) {
    throw new Error(`${what}: plain JSON alone — ${error.message}`, { cause: error });
  }
}

/** Every plugin's script has run: one asking as it loads finds those after it too. */
const extsIn = () =>
  document.readyState === 'loading'
    ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve();

/** handle.ask: what `<plugin>:<name>` offers, asked with `args`: its answer. */
async function extAsk(name, what, args) {
  const [owner, own, ...rest] = String(what).split(':');

  if (rest.length || !EXT_NAME.test(owner) || !OFFER_NAME.test(own || '')) {
    throw new Error(`ask: "${what}" is not <plugin>:<offer>`);
  }

  const asked = extPlain('ask', args);

  await extsIn();
  const ext = exts.get(owner);

  if (!ext) throw new Error(`The ${owner} plugin is not on the board`);
  const offers = ext.hooks.offers;
  const offer = offers && Object.hasOwn(offers, own) ? offers[own] : null;

  if (typeof offer !== 'function') throw new Error(`The ${owner} plugin does not offer ${own}`);
  return extPlain(`${owner}:${own}`, await offer.call(offers, asked, { from: name }));
}

/** handle.highlight: text as escaped markup, coloured by the board's own words for code (highlight.css) when the page
 *  knows the language; a very long one is only escaped, so it never holds the page. */
const LIT_MOST = 200_000;

function extHighlight(text, lang) {
  const said = String(text ?? '');

  if (said.length > LIT_MOST || !hljs.getLanguage(String(lang))) return esc(said);
  return hljs.highlight(said, { language: String(lang), ignoreIllegals: true }).value;
}
