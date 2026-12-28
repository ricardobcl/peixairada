// The example plugin's page part (docs/PLUGINS.md): run in the board's page after its own, it registers its hooks and
// gets its handle back. A place on the rail, in the list's column, and one over both columns with a row of choices, an
// editor and a tree; what it offers other plugins; a tab kind, its box showing the clock its server
// part streams; a row on a card's right-click; what a card says of the TODOs it names, wrong past three of them, its
// mark, one in the chat's header with a box under it, a link of its own scheme; what it does with a JSON block of a reply; a section of Settings › Plugins.
(() => {
  const ext = window.peix?.ext;

  if (!ext) return;

  const ICON = '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>';
  const DESK = '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11"/>';

  // any plugin's row with the same `id` opens on what was pressed last in either; `live` is only ever a visit
  const STAGES = [
    { id: 'alpha', label: 'alpha' },
    { id: 'bravo', label: 'bravo' },
    { id: 'live', label: 'live', visit: true, say: 'read-only' },
  ];

  const values = {
    alpha: { widgets: 3, on: true, colours: ['red', 'green'] },
    bravo: { widgets: 0, on: false, colours: [] },
    live: { widgets: 128, on: true, colours: ['blue'] },
  };

  let desk = null; // the row of the desk while it is open

  /** @type {import('../../lib/plugin-api').PluginHandle} */
  const example = ext.register('example', {
    places: [
      {
        id: 'hello',
        title: 'Example',
        icon: ICON,
        area: 'list',
        count: () => example.chats().filter(chat => chat.x?.example?.todos).length,
        open: box => {
          const named = example.chats().filter(chat => chat.x?.example?.todos);

          box.innerHTML = `<div class="xexample"><h2>Chats that name a TODO</h2>${
            named.length
              ? named
                  .map(
                    chat =>
                      `<button type="button" data-chat="${example.esc(chat.id)}">${example.esc(chat.title)}</button>`,
                  )
                  .join('')
              : '<p>None yet.</p>'
          }</div>`;

          box.onclick = event => {
            const row = event.target.closest('[data-chat]');

            if (row) example.open(row.dataset.chat);
          };
        },
      },
      {
        id: 'desk',
        title: 'Example desk',
        icon: DESK,
        area: 'main',
        // `arg`: what openPlace('desk', { stage }) hands over: that one shown as a visit, yours left as it is
        open: async (box, handle, arg) => {
          box.innerHTML =
            '<header class="xdhead"><h2>Desk</h2><div class="xdrow"></div></header><div class="xdline"></div><div class="xdbody"><div class="xdedit"></div><div class="xdtree"></div></div>';

          const part = name => box.querySelector(name);
          const tree = handle.json(part('.xdtree'), null);
          let editor = null;

          const show = stage => {
            tree.set(values[stage]);
            editor?.set(JSON.stringify(values[stage], null, 2));
          };

          desk = handle.choices(part('.xdrow'), {
            id: 'example-stage',
            label: 'Stage',
            options: STAGES,
            line: part('.xdline'),
            at: arg?.stage,
            from: arg?.from,
            dot: stage => stage === 'bravo' && 'it has no widgets',
            onChange: show,
          });

          editor = await handle.editor(part('.xdedit'), {
            lang: 'json',
            label: 'The value',
            // ⌘⏎: the text as a tree, or what is wrong with it, marked where it is
            onRun: text => {
              try {
                tree.set(JSON.parse(text));
                editor.mark(null);
              } catch (error) {
                editor.mark({ from: Number(/position (\d+)/.exec(error.message)?.[1]) || 0, message: error.message });
              }
            },
          });

          show(desk.value);
        },
        again: arg => desk.go(arg.stage, { visit: true, from: arg.from }), // open already
      },
    ],

    // for another plugin: `await acme.ask('example:todos', { chat })`, how many a chat names
    offers: {
      todos: ({ chat }) => example.chat(chat)?.x?.example?.todos || 0,
    },

    tabs: [
      {
        kind: 'clock',
        title: 'Clock',
        icon: ICON,
        mount: box => {
          box.innerHTML = '<div class="xbar"></div><div class="xexample"><p class="xclock">…</p></div>';
          let stream = null;

          const listen = () => {
            stream = new EventSource(example.url('/clock'));

            stream.onmessage = event => {
              box.querySelector('.xclock').textContent = event.data;
            };
          };

          // the row the board's own tabs have
          const bar = example.bar(box.querySelector('.xbar'), { title: 'Its server’s clock', ic: ICON });

          const drawBar = running =>
            bar.set({
              title: 'Its server’s clock',
              ic: ICON,
              sub: running ? 'ticking' : 'stopped',
              items: [
                {
                  id: 'run',
                  t: running ? 'Stop' : 'Start',
                  fn: () => {
                    if (running) stream.close();
                    else listen();
                    drawBar(!running);
                  },
                },
              ],
            });

          return {
            show: () => {
              listen();
              drawBar(true);
            },
            hide: () => stream?.close(),
            close: () => stream?.close(),
          };
        },
      },
    ],

    rows: (chat, where) =>
      where === 'card'
        ? [
            {
              t: 'Say hello',
              sub: 'the example plugin asks its server part',
              fn: async () => example.note((await example.api('GET', '/hello')).word),
            },
          ]
        : [],

    // `wrong` comes before the other plugins' words, in violet
    under: ({ x }) =>
      x?.example?.todos
        ? { text: `${x.example.todos} TODO${x.example.todos === 1 ? '' : 's'}`, wrong: x.example.todos > 3 }
        : null,

    mark: ({ x }) => (x?.example?.todos ? { icon: ICON, tip: 'The chats that name a TODO', href: 'example:' } : null),

    // a mark in the open chat's header, while it names a TODO, and the box under it
    head: ({ x }) =>
      x?.example?.todos
        ? {
            marks: [{ mark: 'on', leg: 'gone' }, { mark: 'part' }],
            words: 'TODOs to do',
            label: `It names ${x.example.todos}, and nobody says they are done`,
            open: (box, { chat, shut }) => {
              box.innerHTML = `<h3 class="pxmsay">${chat.x.example.todos} to do</h3><p class="pxmwhy">This chat named them.</p><div class="pxmacts"><button type="button" class="pxmbtn">All chats that do</button></div>`;

              box.querySelector('button').onclick = () => {
                shut();
                example.openPlace('hello');
              };
            },
          }
        : null,

    // a button on a block of Claude's newest reply: here one of JSON, said whether it parses
    blocks: block =>
      block.lang === 'json'
        ? {
            label: 'Check it',
            tip: 'Whether it is JSON, by the example plugin',
            icon: ICON,
            fn: ({ text }) => {
              const value = JSON.parse(text); // what it throws is said by the board

              example.note(`JSON, ${Object.keys(value).length} at its top`);
            },
          }
        : null,

    schemes: [{ scheme: 'example', open: () => example.openPlace('hello') }],

    settings: box => {
      box.innerHTML =
        '<div class="srow set stat"><span class="sl"><b>Nothing to set</b><small>A plugin’s own settings are its <code>x.example</code> in the setup file</small></span></div>';
    },
  });
})();
