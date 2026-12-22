// ---- an editor in a plugin's box (API 9, 2026-12-22) ------------------------------------------------------------------
// `handle.editor(box, …)` is CodeMirror 6, fetched the first time a plugin asks for one and never before: its modules are
// vendored as published and named by the page's import map (index.html, scripts/check-modules.mjs), so the page's policy
// is as it was. Its colours are the board's own for code (highlight.css, css/editor.css), in both themes.
// The board's keys stay the board's: they are heard before it (in the capture phase), so ⌘D and ⌥⌘↑↓ are no cursors here;
// ⌥-click and an ⌥-drag are, ⌃G the next match, ⇧⌘L every one. ⌘F and ⌘G with the keys in it are its own find
// (hotFind). Esc shuts what is open in it, then gives the keys back, and the next one steps back in the place.
/** The kit once fetched; a fetch that failed is tried again by the next editor.
 *  @type {ReturnType<typeof cmFetch> | null} */
let cmKit = null;

async function cmFetch() {
  const [state, view, language, commands, search, complete, lezer] = await Promise.all([
    import('@codemirror/state'),
    import('@codemirror/view'),
    import('@codemirror/language'),
    import('@codemirror/commands'),
    import('@codemirror/search'),
    import('@codemirror/autocomplete'),
    import('@lezer/highlight'),
  ]);

  const { tags } = lezer;

  // a language's words in the classes the board colours code by, so an editor and a code box say the same in one ink
  const inks = lezer.tagHighlighter([
    { tag: [tags.keyword, tags.operatorKeyword, tags.modifier, tags.bool, tags.null], class: 'hljs-keyword' },
    { tag: [tags.string, tags.special(tags.string)], class: 'hljs-string' },
    { tag: tags.number, class: 'hljs-number' },
    { tag: tags.comment, class: 'hljs-comment' },
    { tag: tags.propertyName, class: 'hljs-attr' },
    { tag: [tags.typeName, tags.standard(tags.name)], class: 'hljs-built_in' },
    { tag: tags.special(tags.name), class: 'hljs-variable' },
  ]);

  return { state, view, language, commands, search, complete, inks };
}

// SQL's words as a query uses them, in the wide dialect: the whole list of one has 760, and `id`, `name` and `status`,
// which are columns everywhere, among them — in a keyword's ink, and offered over yours
const CM_SQL =
  `add all alter analyze and any as asc begin between both by cascade case cast check coalesce collate column
  commit concurrently conflict constraint create cross current_date current_time current_timestamp current_user database
  declare default delete desc distinct do drop else end escape except exists explain extract fetch filter first following
  for foreign from full function grant group grouping having if ilike in index inner insert intersect interval into is
  isnull join key last lateral leading left like limit materialized natural no not nothing notnull nulls of offset on only
  or order outer over partition preceding primary recursive references rename replace returning revoke right rollback row
  rows schema select sequence set similar some start table temporary then to trailing trigger truncate unbounded union
  unique update using vacuum values view when where window with within`.replace(/\s+/g, ' ');

/** @type {Record<string, (kit: Awaited<ReturnType<typeof cmFetch>>) => Promise<import('@codemirror/state').Extension>>} */
const CM_LANGS = {
  sql: async () => {
    const { sql, SQLDialect, PostgreSQL } = await import('@codemirror/lang-sql');

    return sql({ dialect: SQLDialect.define({ ...PostgreSQL.spec, keywords: CM_SQL }) });
  },
  json: async () => (await import('@codemirror/lang-json')).json(),
  text: async () => [],
};

const CM_WORD = /[\p{L}\p{N}_$]*$/u;
const cmOpen = new Set(); // every editor on the page, for the board's keys (cmKeyed)

/** The editor the keys are in, its find's box included. */
const cmKeyed = () => [...cmOpen].find(view => view.dom.contains(document.activeElement)) || null;

/** ⌘F and ⌘G, ⇧⌘G while the keys are in an editor (hotFind, hotFindStep): its own find. */
function cmFind(dir = 0) {
  const view = cmKeyed();

  if (!view) return false;
  if (!dir) view.peixFind();
  else view.peixStep(dir);
  return true;
}

/** What a plugin says could come, as the editor asks for it. */
function cmSource(name, complete) {
  return async context => {
    const text = context.state.doc.toString();
    const word = CM_WORD.exec(text.slice(Math.max(0, context.pos - 200), context.pos))[0];
    const from = context.pos - word.length;

    if (!word && !context.explicit && text[context.pos - 1] !== '.') return null; // a space, a bracket: nothing asked

    try {
      const given = await complete({ text, pos: context.pos, from, word, asked: context.explicit });

      const options = (Array.isArray(given) ? given : [])
        .filter(one => one && typeof one.label === 'string' && one.label)
        .map(one => ({
          label: one.label,
          type: /^[a-z]+$/.test(one.kind || '') ? one.kind : 'text',
          ...(one.detail ? { detail: String(one.detail) } : {}),
          ...(one.info ? { info: String(one.info) } : {}),
          ...(typeof one.apply === 'string' ? { apply: one.apply } : {}),
          boost: Math.max(-99, Math.min(99, Number(one.boost) || 0)),
        }));

      return options.length ? { from, options, validFor: /^[\p{L}\p{N}_$]*$/u } : null;
    } catch (error) {
      extSlip(name, 'editor: complete', error);
      return null;
    }
  };
}

/** What is marked as wrong: a range and its words, let go once what is in it changes. */
function cmWrong({ state, view }) {
  const set = state.StateEffect.define();

  const field = state.StateField.define({
    create: () => null,
    update(held, change) {
      let now = held;

      if (now && change.docChanged) {
        now = change.changes.touchesRange(now.from, now.to)
          ? null
          : { ...now, from: change.changes.mapPos(now.from, 1), to: change.changes.mapPos(now.to, -1) };
      }

      for (const effect of change.effects) if (effect.is(set)) now = effect.value;
      return now;
    },
    provide: at =>
      view.EditorView.decorations.from(at, held =>
        held
          ? view.Decoration.set([
              view.Decoration.mark({
                class: 'xedwrong',
                attributes: { 'aria-invalid': 'true', 'aria-description': held.message },
              }).range(held.from, held.to),
            ])
          : view.Decoration.none,
      ),
  });

  const told = view.hoverTooltip(
    (editor, pos) => {
      const held = editor.state.field(field);

      if (!held?.message || pos < held.from || pos > held.to) return null;

      return {
        pos: held.from,
        end: held.to,
        create: () => {
          const dom = document.createElement('div');

          dom.className = 'xedsaid';
          dom.textContent = held.message;
          return { dom };
        },
      };
    },
    { hoverTime: 150 },
  );

  return { set, extension: [field, told] };
}

/** A range as `mark` was given it, within the text and never empty: one place is the word there, or the letter before. */
function cmRange(state, wrong) {
  const long = state.doc.length;
  const from = Math.max(0, Math.min(long, Math.floor(Number(wrong.from)) || 0));
  const to = Math.max(from, Math.min(long, Math.floor(Number(wrong.to)) || 0));

  if (to > from) return { from, to };
  const word = state.wordAt(from);

  if (word) return { from: word.from, to: word.to };
  if (from < long && state.sliceDoc(from, from + 1) !== '\n') return { from, to: from + 1 };
  return from > 0 ? { from: from - 1, to: from } : null;
}

/** handle.editor: one in `box`, in place of what was there. */
async function extEditor(name, box, given = {}) {
  extBox('editor', box);

  const lang = given.lang || 'text';

  if (!Object.hasOwn(CM_LANGS, lang)) {
    throw new Error(`editor: ${lang} is none of ${Object.keys(CM_LANGS).join(', ')}`);
  }

  const el = document.createElement('div');
  /** @type {import('@codemirror/view').EditorView & {peixFind?: () => void, peixStep?: (dir: number) => void}} */
  let editor = null;
  let closed = false;

  el.className = 'xed';
  box.replaceChildren(el);

  const close = extKeep(box, () => {
    closed = true;
    cmOpen.delete(editor);
    editor?.destroy();
    el.remove();
  });

  let kit;
  let words;

  try {
    kit = await (cmKit ||= cmFetch());
    words = await CM_LANGS[lang](kit);
  } catch (error) {
    cmKit = null;
    close();
    extSlip(name, 'editor', error);
    throw new Error('The editor could not be loaded: reload the board', { cause: error });
  }

  const { state, view, language, commands, search, complete } = kit;
  const { EditorView } = view;
  const quiet = state.Annotation.define(); // a change the plugin made
  const wrong = cmWrong(kit);
  // made once: an answer is matched to its question by the function that was asked
  const coming = typeof given.complete === 'function' ? [{ autocomplete: cmSource(name, given.complete) }] : [];

  const selected = at =>
    at.selection.ranges
      .filter(range => !range.empty)
      .map(range => at.sliceDoc(range.from, range.to))
      .join('\n');

  const told = (what, call) => {
    try {
      call();
    } catch (error) {
      extSlip(name, `editor: ${what}`, error);
    }
  };

  const keys = [
    ...(typeof given.onRun === 'function'
      ? [
          {
            key: 'Mod-Enter',
            run: at => {
              complete.closeCompletion(at);
              told('onRun', () => given.onRun(at.state.doc.toString(), selected(at.state)));
              return true;
            },
          },
        ]
      : []),
    { key: 'Tab', run: complete.acceptCompletion },
    {
      key: 'Enter',
      run: at => {
        const pick = complete.selectedCompletion(at.state);
        const { head } = at.state.selection.main;
        const word = CM_WORD.exec(at.state.sliceDoc(Math.max(0, head - 200), head))[0];

        if (pick && (pick.apply || pick.label) === word) complete.closeCompletion(at); // typed whole: ⏎ is a new line
        return false;
      },
    },
    { key: 'Ctrl-g', run: search.selectNextOccurrence, preventDefault: true },
    ...complete.closeBracketsKeymap,
    ...complete.completionKeymap,
    ...search.searchKeymap,
    {
      key: 'Escape',
      run: at => {
        if (at.state.selection.ranges.length > 1) return false; // the cursors to one first
        at.contentDOM.blur();
        return true;
      },
    }, // nothing left to shut: the keys back, and the next Esc is the place's
    ...commands.historyKeymap,
    ...commands.defaultKeymap,
    ...(given.readOnly ? [] : [commands.indentWithTab]),
  ];

  editor = new EditorView({
    parent: el,
    state: state.EditorState.create({
      doc: String(given.value ?? ''),
      extensions: [
        view.keymap.of(keys),
        commands.history(),
        words,
        language.syntaxHighlighting(kit.inks),
        language.bracketMatching(),
        language.indentOnInput(),
        complete.closeBrackets(),
        complete.autocompletion({
          defaultKeymap: false,
          icons: false,
          optionClass: option => `xedk-${option.type || 'text'}`,
        }),
        ...(coming.length ? [state.EditorState.languageData.of(() => coming)] : []),
        search.search({ top: true }),
        view.drawSelection(),
        view.dropCursor(),
        view.rectangularSelection(),
        view.crosshairCursor(),
        view.tooltips({ parent: document.body }), // over the place's edge, not cut by it
        state.EditorState.allowMultipleSelections.of(true),
        EditorView.clickAddsSelectionRange.of(event => event.altKey),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          'aria-label': String(given.label || 'Editor'),
          spellcheck: 'false',
          autocorrect: 'off',
          autocapitalize: 'off',
        }),
        ...(given.lines ? [view.lineNumbers()] : []),
        ...(given.placeholder ? [view.placeholder(String(given.placeholder))] : []),
        ...(given.readOnly ? [state.EditorState.readOnly.of(true)] : []),
        wrong.extension,
        EditorView.updateListener.of(update => {
          if (!update.docChanged || typeof given.onChange !== 'function') return;
          if (update.transactions.some(change => change.annotation(quiet))) return;
          told('onChange', () => given.onChange(update.state.doc.toString()));
        }),
      ],
    }),
  });

  if (closed) {
    editor.destroy();
  } // its place was shut while it was on its way
  else cmOpen.add(editor);

  editor.peixFind = () => search.openSearchPanel(editor);
  editor.peixStep = dir => (dir > 0 ? search.findNext(editor) : search.findPrevious(editor));

  return {
    value: () => editor.state.doc.toString(),
    set(text) {
      const next = String(text ?? '');

      if (closed || next === editor.state.doc.toString()) return;

      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: next },
        selection: { anchor: Math.min(editor.state.selection.main.head, next.length) },
        annotations: [quiet.of(true), commands.isolateHistory.of('full')],
      });
    },
    selection() {
      const { from, to } = editor.state.selection.main;

      return { from, to, text: editor.state.sliceDoc(from, to) };
    },
    focus: () => !closed && editor.focus(),
    mark(said) {
      if (closed) return;
      const range = said && cmRange(editor.state, said);

      editor.dispatch({
        effects: [
          wrong.set.of(range ? { ...range, message: String(said.message || '') } : null),
          ...(range ? [EditorView.scrollIntoView(range.from)] : []),
        ],
      });
    },
    find: () => !closed && editor.peixFind(),
    close,
  };
}
