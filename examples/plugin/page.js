// The example plugin's page part (docs/PLUGINS.md): run in the board's page after its own, it registers its hooks and
// gets its handle back. A place on the rail, in the list's column; a tab kind, its box showing the clock its server
// part streams; a row on a card's right-click; a line under a card that names TODOs; a section of Settings › Plugins.
(() => {
  const ext = window.peix?.ext;

  if (!ext) return;

  const ICON = '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>';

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
    ],

    tabs: [
      {
        kind: 'clock',
        title: 'Clock',
        icon: ICON,
        mount: box => {
          box.innerHTML = '<div class="xexample"><h2>Its server’s clock</h2><p class="xclock">…</p></div>';
          let stream = null;

          return {
            show: () => {
              stream = new EventSource(example.url('/clock'));

              stream.onmessage = event => {
                box.querySelector('.xclock').textContent = event.data;
              };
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

    under: chat =>
      chat.x?.example?.todos ? `▸ ${chat.x.example.todos} TODO${chat.x.example.todos === 1 ? '' : 's'}` : null,

    settings: box => {
      box.innerHTML =
        '<div class="srow set stat"><span class="sl"><b>Nothing to set</b><small>A plugin’s own settings are its <code>x.example</code> in the setup file</small></span></div>';
    },
  });
})();
