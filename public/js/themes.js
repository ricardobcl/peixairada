// ---- themes: one keystroke re-skins the board (2026-10-10) ----------------------------------------------
// Omarchy's way: a theme is every surface at once — the cards, the transcript, the code, the drawer's sixteen colours,
// the header's black and the status bar — picked from a grid that the board behind follows (⌥⌘Y). Omarchy's, and
// Black (2026-10-30): the board's own dark on true black — every ground #000, a hair lifted for the cards, its own
// colours, the projects' kept as set (asSet: skinColor leaves them), the terminal black too; and Softened (2026-11-01).
// Every theme lays the chat in a frame (2026-11-01, round XVII's C1): the window's ground, the sidebar and the status
// bar its `crust`, the chat a sheet in it — a theme changes the colours, never the window's shape.
// A half is light or dark, and the board wears its appearance whatever macOS shows (2026-10-12; the dark rules read
// the root's data-theme). A theme is a family of two halves (FAMILIES, below), and the appearance picks the half.
// A project keeps its hue — its
// colour moves to the theme's nearest (skinColor; worn as set until 2026-10-14 was a switch). `crust` is the
// theme's darkest (lightest, in a light one): the frame, the splitter's, the status bar's ground.
const SKINS = {
  black: {
    name: 'Black',
    dark: true,
    asSet: true,
    bg: '#000000',
    panel: '#0a0a0a',
    raise: '#161616',
    crust: '#000000',
    ink: '#ececea',
    muted: '#8f8f8a',
    line: '#1f1f1d',
    accent: '#e08a68',
    working: '#d9a82a',
    idle: '#2f9e5b',
    needs: '#ef6060',
    watch: '#45c8c8',
    spend: '#f28a3c',
    code: '#000000',
    hl: ['#7c7c74', '#c678dd', '#98c379', '#d19a66', '#61afef', '#e5c07b', '#e06c75', '#8fa6c4'],
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
    ansi: [
      '#1c1c1c',
      '#ef6060',
      '#5fb86a',
      '#d9a82a',
      '#5b8def',
      '#b07ce8',
      '#45c8c8',
      '#d0d0cc',
      '#5a5a57',
      '#ff7b7b',
      '#7fd18a',
      '#f0c24a',
      '#7fa8ff',
      '#c99bf5',
      '#6fe0e0',
      '#f4f4f0',
    ],
  },
  'tokyo-night': {
    name: 'Tokyo Night',
    dark: true,
    bg: '#1a1b26',
    panel: '#1f2335',
    raise: '#24283b',
    crust: '#16161e',
    ink: '#c0caf5',
    muted: '#8790bd',
    line: '#292e42',
    accent: '#7aa2f7',
    working: '#e0af68',
    idle: '#9ece6a',
    needs: '#f7768e',
    watch: '#7dcfff',
    spend: '#ff9e64',
    code: '#16161e',
    hl: ['#565f89', '#bb9af7', '#9ece6a', '#ff9e64', '#7aa2f7', '#e0af68', '#f7768e', '#7dcfff'],
    proj: ['#7aa2f7', '#bb9af7', '#9ece6a', '#ff9e64', '#f7768e', '#7dcfff', '#e0af68', '#73daca'],
    ansi: [
      '#15161e',
      '#f7768e',
      '#9ece6a',
      '#e0af68',
      '#7aa2f7',
      '#bb9af7',
      '#7dcfff',
      '#a9b1d6',
      '#414868',
      '#f7768e',
      '#9ece6a',
      '#e0af68',
      '#7aa2f7',
      '#bb9af7',
      '#7dcfff',
      '#c0caf5',
    ],
  },
  catppuccin: {
    name: 'Catppuccin',
    dark: true,
    bg: '#1e1e2e',
    panel: '#24273a',
    raise: '#313244',
    crust: '#11111b',
    ink: '#cdd6f4',
    muted: '#9399b2',
    line: '#313244',
    accent: '#cba6f7',
    working: '#f9e2af',
    idle: '#a6e3a1',
    needs: '#f38ba8',
    watch: '#94e2d5',
    spend: '#fab387',
    code: '#181825',
    hl: ['#6c7086', '#cba6f7', '#a6e3a1', '#fab387', '#89b4fa', '#f9e2af', '#f38ba8', '#94e2d5'],
    proj: ['#89b4fa', '#cba6f7', '#a6e3a1', '#fab387', '#f38ba8', '#94e2d5', '#f9e2af', '#f5c2e7'],
    ansi: [
      '#45475a',
      '#f38ba8',
      '#a6e3a1',
      '#f9e2af',
      '#89b4fa',
      '#f5c2e7',
      '#94e2d5',
      '#bac2de',
      '#585b70',
      '#f38ba8',
      '#a6e3a1',
      '#f9e2af',
      '#89b4fa',
      '#f5c2e7',
      '#94e2d5',
      '#a6adc8',
    ],
  },
  gruvbox: {
    name: 'Gruvbox',
    dark: true,
    bg: '#282828',
    panel: '#32302f',
    raise: '#3c3836',
    crust: '#1d2021',
    ink: '#ebdbb2',
    muted: '#a89984',
    line: '#45403d',
    accent: '#fe8019',
    working: '#fabd2f',
    idle: '#b8bb26',
    needs: '#fb4934',
    watch: '#8ec07c',
    spend: '#fe8019',
    code: '#1d2021',
    hl: ['#928374', '#fb4934', '#b8bb26', '#d3869b', '#83a598', '#fabd2f', '#fe8019', '#8ec07c'],
    proj: ['#83a598', '#d3869b', '#b8bb26', '#fe8019', '#fb4934', '#8ec07c', '#fabd2f'],
    ansi: [
      '#282828',
      '#cc241d',
      '#98971a',
      '#d79921',
      '#458588',
      '#b16286',
      '#689d6a',
      '#a89984',
      '#928374',
      '#fb4934',
      '#b8bb26',
      '#fabd2f',
      '#83a598',
      '#d3869b',
      '#8ec07c',
      '#ebdbb2',
    ],
  },
  everforest: {
    name: 'Everforest',
    dark: true,
    bg: '#2d353b',
    panel: '#343f44',
    raise: '#3d484d',
    crust: '#232a2e',
    ink: '#d3c6aa',
    muted: '#859289',
    line: '#475258',
    accent: '#a7c080',
    working: '#dbbc7f',
    idle: '#a7c080',
    needs: '#e67e80',
    watch: '#83c092',
    spend: '#e69875',
    code: '#232a2e',
    hl: ['#859289', '#e67e80', '#a7c080', '#d699b6', '#7fbbb3', '#dbbc7f', '#e69875', '#83c092'],
    proj: ['#7fbbb3', '#d699b6', '#a7c080', '#e69875', '#e67e80', '#83c092', '#dbbc7f'],
    ansi: [
      '#475258',
      '#e67e80',
      '#a7c080',
      '#dbbc7f',
      '#7fbbb3',
      '#d699b6',
      '#83c092',
      '#d3c6aa',
      '#859289',
      '#e67e80',
      '#a7c080',
      '#dbbc7f',
      '#7fbbb3',
      '#d699b6',
      '#83c092',
      '#d3c6aa',
    ],
  },
  kanagawa: {
    name: 'Kanagawa',
    dark: true,
    bg: '#1f1f28',
    panel: '#2a2a37',
    raise: '#363646',
    crust: '#16161d',
    ink: '#dcd7ba',
    muted: '#727169',
    line: '#363646',
    accent: '#7e9cd8',
    working: '#e6c384',
    idle: '#98bb6c',
    needs: '#ff5d62',
    watch: '#7fb4ca',
    spend: '#ffa066',
    code: '#16161d',
    hl: ['#727169', '#957fb8', '#98bb6c', '#d27e99', '#7e9cd8', '#e6c384', '#ffa066', '#7aa89f'],
    proj: ['#7e9cd8', '#957fb8', '#98bb6c', '#ffa066', '#ff5d62', '#7aa89f', '#e6c384', '#d27e99'],
    ansi: [
      '#16161d',
      '#c34043',
      '#76946a',
      '#c0a36e',
      '#7e9cd8',
      '#957fb8',
      '#6a9589',
      '#c8c093',
      '#727169',
      '#e82424',
      '#98bb6c',
      '#e6c384',
      '#7fb4ca',
      '#938aa9',
      '#7aa89f',
      '#dcd7ba',
    ],
  },
  'rose-pine': {
    name: 'Rosé Pine',
    dark: true,
    bg: '#191724',
    panel: '#1f1d2e',
    raise: '#26233a',
    crust: '#13111d',
    ink: '#e0def4',
    muted: '#908caa',
    line: '#26233a',
    accent: '#ebbcba',
    working: '#f6c177',
    idle: '#9ccfd8',
    needs: '#eb6f92',
    watch: '#31748f',
    spend: '#f6c177',
    code: '#13111d',
    hl: ['#6e6a86', '#c4a7e7', '#f6c177', '#ebbcba', '#9ccfd8', '#f6c177', '#eb6f92', '#31748f'],
    proj: ['#9ccfd8', '#c4a7e7', '#31748f', '#f6c177', '#eb6f92', '#ebbcba'],
    ansi: [
      '#26233a',
      '#eb6f92',
      '#31748f',
      '#f6c177',
      '#9ccfd8',
      '#c4a7e7',
      '#ebbcba',
      '#e0def4',
      '#6e6a86',
      '#eb6f92',
      '#31748f',
      '#f6c177',
      '#9ccfd8',
      '#c4a7e7',
      '#ebbcba',
      '#e0def4',
    ],
  },
  nord: {
    name: 'Nord',
    dark: true,
    bg: '#2e3440',
    panel: '#3b4252',
    raise: '#434c5e',
    crust: '#242933',
    ink: '#eceff4',
    muted: '#9aa3b5',
    line: '#434c5e',
    accent: '#88c0d0',
    working: '#ebcb8b',
    idle: '#a3be8c',
    needs: '#bf616a',
    watch: '#8fbcbb',
    spend: '#d08770',
    code: '#242933',
    hl: ['#616e88', '#81a1c1', '#a3be8c', '#b48ead', '#88c0d0', '#ebcb8b', '#d08770', '#8fbcbb'],
    proj: ['#81a1c1', '#b48ead', '#a3be8c', '#d08770', '#bf616a', '#88c0d0', '#ebcb8b'],
    ansi: [
      '#3b4252',
      '#bf616a',
      '#a3be8c',
      '#ebcb8b',
      '#81a1c1',
      '#b48ead',
      '#88c0d0',
      '#e5e9f0',
      '#4c566a',
      '#bf616a',
      '#a3be8c',
      '#ebcb8b',
      '#81a1c1',
      '#b48ead',
      '#8fbcbb',
      '#eceff4',
    ],
  },
  'matte-black': {
    name: 'Matte Black',
    dark: true,
    bg: '#121212',
    panel: '#181818',
    raise: '#202020',
    crust: '#0b0b0b',
    ink: '#eaeaea',
    muted: '#8a8a8d',
    line: '#262626',
    accent: '#f59e0b',
    working: '#f59e0b',
    idle: '#bebebe',
    needs: '#d35f5f',
    watch: '#8a8a8d',
    spend: '#f59e0b',
    code: '#0b0b0b',
    hl: ['#5c5c5c', '#f59e0b', '#bebebe', '#e68e0d', '#d0d0d0', '#f59e0b', '#d35f5f', '#9a9a9a'],
    proj: ['#8a8a8d', '#bebebe', '#e68e0d', '#d35f5f', '#f59e0b', '#666666'],
    ansi: [
      '#333333',
      '#d35f5f',
      '#bebebe',
      '#f59e0b',
      '#8a8a8d',
      '#e68e0d',
      '#a0a0a0',
      '#bebebe',
      '#5c5c5c',
      '#d35f5f',
      '#eaeaea',
      '#ffc107',
      '#bebebe',
      '#f59e0b',
      '#d0d0d0',
      '#ffffff',
    ],
  },
  // Softened (2026-11-01, round XV's T9): the board's light as it was before the frame, softened — the whites gone,
  // the grounds two steps apart. Its colours the board's own, as Black's.
  softened: {
    name: 'Softened',
    dark: false,
    asSet: true,
    bg: '#efeee9',
    panel: '#f5f4f0',
    raise: '#e5e3db',
    crust: '#e3e2dc',
    ink: '#21211e',
    muted: '#5e5d56',
    line: '#d6d5cd',
    accent: '#b05232',
    working: '#d9a82a',
    idle: '#237a48',
    needs: '#b42e2e',
    watch: '#0a7474',
    spend: '#e8782a',
    code: '#e7e5de',
    hl: ['#5f5e57', '#9c27a0', '#3c7832', '#82560f', '#2560be', '#8a6310', '#b83c2e', '#6b7f9e'],
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
    tok: {
      '--tool-bg': '#e9e8e2',
      '--code-line': '#d5d3ca',
      '--inline-bg': 'rgb(40 38 30 / .07)',
      '--snip-claude': '#42413b',
      '--nocolor': '#b1b0a8',
      '--ended': '#9f9e96',
      '--term-bg': '#eae8e2',
      '--unread': '#9c4426',
    },
    codeInk: '#9e3f1f',
    you: '#21756a',
  },
  // Flashbang (2026-11-16): a traditional light theme, every ground white — the list, home and the frame too; the drawer
  // the default iTerm2 profile's Light set (Tango) on white, every selection macOS's blue (--page-sel too); the window's title bar
  // white too. Its frame is level with the chat and the cards are white on white, raised by their shadow alone (2026-11-24).
  flashbang: {
    name: 'Flashbang',
    dark: false,
    asSet: true,
    titlebar: true,
    bg: '#ffffff',
    panel: '#ffffff',
    raise: '#f2f2f2',
    crust: '#ffffff',
    ink: '#1f1f1f',
    muted: '#5e5e5e',
    line: '#e3e3e3',
    accent: '#ad5030',
    working: '#d9a82a',
    idle: '#237a48',
    needs: '#b42e2e',
    watch: '#0a7474',
    spend: '#e8782a',
    code: '#f6f6f6',
    hl: ['#5f5e57', '#9c27a0', '#3c7832', '#82560f', '#2560be', '#8a6310', '#b83c2e', '#6b7f9e'],
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
    ansi: [
      '#000000',
      '#cc0000',
      '#4e9a06',
      '#c4a000',
      '#3465a4',
      '#75507b',
      '#06989a',
      '#d3d7cf',
      '#555753',
      '#ef2929',
      '#8ae234',
      '#fce94f',
      '#729fcf',
      '#ad7fa8',
      '#34e2e2',
      '#eeeeec',
    ],
    tok: { '--term-bg': '#ffffff', '--term-sel': '#b5d5ff', '--page-sel': '#b5d5ff' },
  },
  'catppuccin-latte': {
    name: 'Catppuccin Latte',
    dark: false,
    bg: '#eff1f5',
    panel: '#ffffff',
    raise: '#e6e9ef',
    crust: '#dce0e8',
    ink: '#4c4f69',
    muted: '#6c6f85',
    line: '#ccd0da',
    accent: '#8839ef',
    working: '#df8e1d',
    idle: '#40a02b',
    needs: '#d20f39',
    watch: '#179299',
    spend: '#fe640b',
    code: '#e6e9ef',
    hl: ['#9ca0b0', '#8839ef', '#40a02b', '#fe640b', '#1e66f5', '#df8e1d', '#d20f39', '#179299'],
    proj: ['#1e66f5', '#8839ef', '#40a02b', '#fe640b', '#d20f39', '#179299', '#df8e1d'],
    ansi: [
      '#5c5f77',
      '#d20f39',
      '#40a02b',
      '#df8e1d',
      '#1e66f5',
      '#ea76cb',
      '#179299',
      '#acb0be',
      '#6c6f85',
      '#d20f39',
      '#40a02b',
      '#df8e1d',
      '#1e66f5',
      '#ea76cb',
      '#179299',
      '#bcc0cc',
    ],
  },
  'flexoki-light': {
    name: 'Flexoki Light',
    dark: false,
    bg: '#fffcf0',
    panel: '#ffffff',
    raise: '#f2f0e5',
    crust: '#e6e4d9',
    ink: '#100f0f',
    muted: '#6f6e69',
    line: '#e6e4d9',
    accent: '#205ea6',
    working: '#ad8301',
    idle: '#66800b',
    needs: '#af3029',
    watch: '#24837b',
    spend: '#bc5215',
    code: '#f2f0e5',
    hl: ['#b7b5ac', '#5e409d', '#66800b', '#bc5215', '#205ea6', '#ad8301', '#af3029', '#24837b'],
    proj: ['#205ea6', '#5e409d', '#66800b', '#bc5215', '#af3029', '#24837b', '#ad8301', '#a02f6f'],
    ansi: [
      '#100f0f',
      '#af3029',
      '#66800b',
      '#ad8301',
      '#205ea6',
      '#a02f6f',
      '#24837b',
      '#6f6e69',
      '#575653',
      '#d14d41',
      '#879a39',
      '#d0a215',
      '#4385be',
      '#ce5d97',
      '#3aa99f',
      '#b7b5ac',
    ],
  },
  'tokyo-day': {
    name: 'Tokyo Night Day',
    dark: false,
    bg: '#e1e2e7',
    panel: '#e9e9ed',
    raise: '#d6d8e3',
    crust: '#d0d5e3',
    ink: '#3760bf',
    muted: '#6172b0',
    line: '#c4c8da',
    accent: '#2e7de9',
    working: '#8c6c3e',
    idle: '#587539',
    needs: '#c64343',
    watch: '#007197',
    spend: '#b15c00',
    code: '#d0d5e3',
    hl: ['#848cb5', '#9854f1', '#587539', '#b15c00', '#2e7de9', '#8c6c3e', '#c64343', '#007197'],
    proj: ['#2e7de9', '#9854f1', '#587539', '#b15c00', '#c64343', '#007197', '#8c6c3e', '#118c74'],
    ansi: [
      '#6172b0',
      '#f52a65',
      '#587539',
      '#8c6c3e',
      '#2e7de9',
      '#9854f1',
      '#007197',
      '#a8aecb',
      '#8990b3',
      '#f52a65',
      '#587539',
      '#8c6c3e',
      '#2e7de9',
      '#9854f1',
      '#007197',
      '#c4c8da',
    ],
  },
  'gruvbox-light': {
    name: 'Gruvbox Light',
    dark: false,
    bg: '#fbf1c7',
    panel: '#f9f5d7',
    raise: '#f2e5bc',
    crust: '#ebdbb2',
    ink: '#3c3836',
    muted: '#7c6f64',
    line: '#d5c4a1',
    accent: '#af3a03',
    working: '#b57614',
    idle: '#79740e',
    needs: '#9d0006',
    watch: '#427b58',
    spend: '#af3a03',
    code: '#f2e5bc',
    hl: ['#928374', '#9d0006', '#79740e', '#8f3f71', '#076678', '#b57614', '#af3a03', '#427b58'],
    proj: ['#076678', '#8f3f71', '#79740e', '#af3a03', '#9d0006', '#427b58', '#b57614'],
    ansi: [
      '#3c3836',
      '#cc241d',
      '#98971a',
      '#d79921',
      '#458588',
      '#b16286',
      '#689d6a',
      '#7c6f64',
      '#928374',
      '#9d0006',
      '#79740e',
      '#b57614',
      '#076678',
      '#8f3f71',
      '#427b58',
      '#504945',
    ],
  },
  'rose-pine-dawn': {
    name: 'Rosé Pine Dawn',
    dark: false,
    bg: '#faf4ed',
    panel: '#fffaf3',
    raise: '#f4ede8',
    crust: '#f2e9e1',
    ink: '#575279',
    muted: '#797593',
    line: '#dfdad9',
    accent: '#d7827e',
    working: '#ea9d34',
    idle: '#56949f',
    needs: '#b4637a',
    watch: '#286983',
    spend: '#ea9d34',
    code: '#f2e9e1',
    hl: ['#9893a5', '#907aa9', '#ea9d34', '#d7827e', '#56949f', '#ea9d34', '#b4637a', '#286983'],
    proj: ['#56949f', '#907aa9', '#286983', '#ea9d34', '#b4637a', '#d7827e'],
    ansi: [
      '#797593',
      '#b4637a',
      '#286983',
      '#ea9d34',
      '#56949f',
      '#907aa9',
      '#d7827e',
      '#cecacd',
      '#9893a5',
      '#b4637a',
      '#286983',
      '#ea9d34',
      '#56949f',
      '#907aa9',
      '#d7827e',
      '#dfdad9',
    ],
  },
  'everforest-light': {
    name: 'Everforest Light',
    dark: false,
    bg: '#fdf6e3',
    panel: '#fffbef',
    raise: '#f4f0d9',
    crust: '#efebd4',
    ink: '#5c6a72',
    muted: '#829181',
    line: '#e0dcc7',
    accent: '#8da101',
    working: '#dfa000',
    idle: '#8da101',
    needs: '#f85552',
    watch: '#35a77c',
    spend: '#f57d26',
    code: '#f4f0d9',
    hl: ['#939f91', '#f85552', '#8da101', '#df69ba', '#3a94c5', '#dfa000', '#f57d26', '#35a77c'],
    proj: ['#3a94c5', '#df69ba', '#8da101', '#f57d26', '#f85552', '#35a77c', '#dfa000'],
    ansi: [
      '#5c6a72',
      '#f85552',
      '#8da101',
      '#dfa000',
      '#3a94c5',
      '#df69ba',
      '#35a77c',
      '#e0dcc7',
      '#829181',
      '#f85552',
      '#8da101',
      '#dfa000',
      '#3a94c5',
      '#df69ba',
      '#35a77c',
      '#efebd4',
    ],
  },
  'kanagawa-lotus': {
    name: 'Kanagawa Lotus',
    dark: false,
    bg: '#f2ecbc',
    panel: '#f6f1cc',
    raise: '#e5ddb0',
    crust: '#dcd5ac',
    ink: '#545464',
    muted: '#716e61',
    line: '#d5cea3',
    accent: '#4d699b',
    working: '#de9800',
    idle: '#6f894e',
    needs: '#c84053',
    watch: '#4e8ca2',
    spend: '#cc6d00',
    code: '#e5ddb0',
    hl: ['#8a8980', '#624c83', '#6f894e', '#b35b79', '#4d699b', '#77713f', '#cc6d00', '#597b75'],
    proj: ['#4d699b', '#624c83', '#6f894e', '#cc6d00', '#c84053', '#597b75', '#77713f', '#b35b79'],
    ansi: [
      '#545464',
      '#c84053',
      '#6f894e',
      '#77713f',
      '#4d699b',
      '#b35b79',
      '#597b75',
      '#716e61',
      '#8a8980',
      '#d7474b',
      '#6e915f',
      '#836f4a',
      '#6693bf',
      '#624c83',
      '#5e857a',
      '#43436c',
    ],
  },
  'flexoki-dark': {
    name: 'Flexoki Dark',
    dark: true,
    bg: '#1c1b1a',
    panel: '#232221',
    raise: '#282726',
    crust: '#100f0f',
    ink: '#cecdc3',
    muted: '#878580',
    line: '#343331',
    accent: '#4385be',
    working: '#d0a215',
    idle: '#879a39',
    needs: '#d14d41',
    watch: '#3aa99f',
    spend: '#da702c',
    code: '#100f0f',
    hl: ['#575653', '#8b7ec8', '#879a39', '#da702c', '#4385be', '#d0a215', '#d14d41', '#3aa99f'],
    proj: ['#4385be', '#8b7ec8', '#879a39', '#da702c', '#d14d41', '#3aa99f', '#d0a215', '#ce5d97'],
    ansi: [
      '#100f0f',
      '#d14d41',
      '#879a39',
      '#d0a215',
      '#4385be',
      '#ce5d97',
      '#3aa99f',
      '#878580',
      '#575653',
      '#af3029',
      '#66800b',
      '#ad8301',
      '#205ea6',
      '#a02f6f',
      '#24837b',
      '#cecdc3',
    ],
  },
  'nord-light': {
    name: 'Nord Light',
    dark: false,
    bg: '#eceff4',
    panel: '#f4f6f9',
    raise: '#e5e9f0',
    crust: '#d8dee9',
    ink: '#2e3440',
    muted: '#4c566a',
    line: '#d8dee9',
    accent: '#5e81ac',
    working: '#b48a3c',
    idle: '#5f8a4a',
    needs: '#bf616a',
    watch: '#4c8a89',
    spend: '#b5664d',
    code: '#e5e9f0',
    hl: ['#7b88a1', '#5e81ac', '#5f8a4a', '#9a6b93', '#3f7d93', '#a37b2c', '#b5664d', '#4c8a89'],
    proj: ['#5e81ac', '#9a6b93', '#5f8a4a', '#b5664d', '#bf616a', '#3f7d93', '#a37b2c'],
    ansi: [
      '#3b4252',
      '#bf616a',
      '#5f8a4a',
      '#a37b2c',
      '#5e81ac',
      '#9a6b93',
      '#3f7d93',
      '#d8dee9',
      '#4c566a',
      '#bf616a',
      '#5f8a4a',
      '#a37b2c',
      '#5e81ac',
      '#9a6b93',
      '#4c8a89',
      '#e5e9f0',
    ],
  },
  // Graphite (2026-12-11): a look after Linear's 2026 release — four near-black grounds a step apart, hairlines, one
  // accent, a project's colour kept as set; its light half near-white on a pale frame. In the board's own warm grey
  // and terracotta (2026-12-12; Linear's cool grey and indigo the day before). The rest of the look — rows for cards,
  // pills, the weights, the rail, the properties — is public/css/graphite.css and public/js/graphite.js, which read
  // data-skin.
  graphite: {
    name: 'Graphite',
    dark: true,
    asSet: true,
    bg: '#121110',
    panel: '#181715',
    raise: '#201f1c',
    crust: '#0b0a09',
    ink: '#f4f2ec',
    muted: '#98948b',
    line: '#262521',
    accent: '#e08a68',
    working: '#d9a82a',
    idle: '#2f9e5b',
    needs: '#f36464',
    watch: '#45c8c8',
    spend: '#f28a3c',
    code: '#181715',
    hl: ['#7c7c74', '#c678dd', '#98c379', '#d19a66', '#61afef', '#e5c07b', '#e06c75', '#8fa6c4'],
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
    codeInk: '#d9d5ca',
    ansi: [
      '#1e1d1a',
      '#ef6060',
      '#5fb86a',
      '#d9a82a',
      '#5b8def',
      '#b07ce8',
      '#45c8c8',
      '#d9d5ca',
      '#69665f',
      '#ff7b7b',
      '#7fd18a',
      '#f0c24a',
      '#7fa8ff',
      '#c99bf5',
      '#6fe0e0',
      '#f4f2ec',
    ],
  },
  'graphite-light': {
    name: 'Graphite Light',
    dark: false,
    asSet: true,
    bg: '#fbfaf7',
    panel: '#f6f5f1',
    raise: '#eceae4',
    crust: '#f1f0ec',
    ink: '#21211e',
    muted: '#5c5b54',
    line: '#e2e0d9',
    accent: '#ad5030',
    working: '#d9a82a',
    idle: '#116e3d',
    needs: '#a61e22',
    watch: '#066b6b',
    spend: '#e8782a',
    code: '#f4f3ee',
    hl: ['#5f5e57', '#9c27a0', '#3c7832', '#82560f', '#2560be', '#8a6310', '#b83c2e', '#6b7f9e'],
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
    codeInk: '#42413b',
  },
};

// the board's own, as a tile in the picker draws them (the tokens themselves are :root's; the crust its frame)
const OWN_SKINS = {
  dark: {
    name: 'peixAIrada',
    dark: true,
    bg: '#1c1c1a',
    panel: '#22221f',
    crust: '#282825',
    ink: '#e6e4dc',
    muted: '#9d9c92',
    line: '#2e2e2b',
    accent: '#e08a68',
    working: '#d9a82a',
    idle: '#2f9e5b',
    needs: '#f36464',
    watch: '#45c8c8',
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
  },
  light: {
    name: 'peixAIrada',
    dark: false,
    bg: '#f1f0ec',
    panel: '#f5f4f0',
    crust: '#dedcd6',
    ink: '#21211e',
    muted: '#5c5b54',
    line: '#d6d5cd',
    accent: '#ad5030',
    working: '#d9a82a',
    idle: '#116e3d',
    needs: '#a61e22',
    watch: '#066b6b',
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
  },
};

// A theme is a family of two halves (2026-11-01, round XVII's A1; two slots, a dark theme and a light one picked apart,
// before — Auto paired strangers): the appearance (Auto · Dark · Light) picks the half, the family the same day and
// night (prefs.theme). The halves a palette lacked are its own published variant (Tokyo Night Day, Gruvbox Light, Rosé
// Pine Dawn, Everforest Light, Kanagawa Lotus, Flexoki Dark; Nord Light Nord's Snow Storm); Black, Matte Black,
// Softened and Flashbang have one half, the other the board's own. In the picker's order.
const FAMILIES = {
  own: { name: 'peixAIrada', dark: 'own-dark', light: 'own-light' },
  'tokyo-night': { name: 'Tokyo Night', dark: 'tokyo-night', light: 'tokyo-day' },
  catppuccin: { name: 'Catppuccin', dark: 'catppuccin', light: 'catppuccin-latte' },
  gruvbox: { name: 'Gruvbox', dark: 'gruvbox', light: 'gruvbox-light' },
  'rose-pine': { name: 'Rosé Pine', dark: 'rose-pine', light: 'rose-pine-dawn' },
  everforest: { name: 'Everforest', dark: 'everforest', light: 'everforest-light' },
  kanagawa: { name: 'Kanagawa', dark: 'kanagawa', light: 'kanagawa-lotus' },
  flexoki: { name: 'Flexoki', dark: 'flexoki-dark', light: 'flexoki-light' },
  nord: { name: 'Nord', dark: 'nord', light: 'nord-light' },
  black: { name: 'Black', dark: 'black', light: 'own-light' },
  'matte-black': { name: 'Matte Black', dark: 'matte-black', light: 'own-light' },
  softened: { name: 'Softened', dark: 'own-dark', light: 'softened' },
  flashbang: { name: 'Flashbang', dark: 'own-dark', light: 'flashbang' },
  graphite: { name: 'Graphite', dark: 'graphite', light: 'graphite-light' },
};

/** Each family's halves as the board ships them: an edit of yours points a half elsewhere (editSync), this keeps where
 *  it pointed, for Reset and the maker's *Back to*. */
const FAMILY_HALVES = Object.fromEntries(
  Object.entries(FAMILIES).map(([family, fam]) => [family, { dark: fam.dark, light: fam.light }]),
);

/** A half's family — the first that has it, so the board's own is the board's own family's. */
const famOf = skin =>
  skin
    ? Object.keys(FAMILIES).find(family => FAMILIES[family].dark === skin || FAMILIES[family].light === skin) || null
    : null;

const halfOf = (family, dark) => (FAMILIES[family] || FAMILIES.own)[dark ? 'dark' : 'light'];

const ANSI = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
];

// Inks fitted (2026-11-01, round XV): a theme's small-text colours hold 4.5:1 on the grounds they are set on — each
// moved in OKLCH lightness, its hue and chroma kept (chroma cut only where sRGB ends), away from its grounds until it
// holds INK_MIN, a margin for grounds composited. The board's own are fitted in the CSS (the same rule, run once); a
// theme's here, as its block is written: its own inks, and for what it has none of — the PR and ticket states, VS
// Code's blue — the board's of its appearance, before their fit. A ground is a colour, or the ink itself at a tint
// over one (a chip's wash, the asking red's). → test/inks.test.mjs
const INK_MIN = 4.6;

const INK_BASE = {
  light: {
    'pr-open': '#1a6c3b',
    'pr-merged': '#6634c0',
    'pr-closed': '#b42e2e',
    'pr-draft': '#5c5c56',
    'tk-todo': '#4f5b6c',
    'tk-doing': '#1556ad',
    'tk-done': '#156b48',
    vscode: '#0066b8',
  },
  dark: {
    'pr-open': '#3fb950',
    'pr-merged': '#a371f7',
    'pr-closed': '#f85149',
    'pr-draft': '#8b8b85',
    'tk-todo': '#8c9bab',
    'tk-doing': '#579dff',
    'tk-done': '#4bce97',
    vscode: '#4aa5f0',
  },
};

const rgbOf = hex => {
  const packed = parseInt(hex.slice(1), 16);

  return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255];
};

const hexOf = rgb =>
  `#${rgb
    .map(channel =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const linOf = channel => ((channel /= 255) <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const gamOf = channel => 255 * (channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055);
const lumOf = rgb => 0.2126 * linOf(rgb[0]) + 0.7152 * linOf(rgb[1]) + 0.0722 * linOf(rgb[2]);

const contrastOf = (rgbA, rgbB) => {
  const lumA = lumOf(rgbA);
  const lumB = lumOf(rgbB);

  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
};

const mixOf = (rgbA, rgbB, weight) => rgbA.map((channel, index) => channel * weight + rgbB[index] * (1 - weight));

const oklchOf = rgb => {
  const [red, green, blue] = rgb.map(linOf);
  const coneL = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const coneM = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const coneS = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);

  const axisA = 1.9779984951 * coneL - 2.428592205 * coneM + 0.4505937099 * coneS;
  const axisB = 0.0259040371 * coneL + 0.7827717662 * coneM - 0.808675766 * coneS;

  return [
    0.2104542553 * coneL + 0.793617785 * coneM - 0.0040720468 * coneS,
    Math.hypot(axisA, axisB),
    Math.atan2(axisB, axisA),
  ];
};

const fromOklch = (lightness, chroma, hue) => {
  for (let cut = chroma; ; cut -= 0.002) {
    const axisA = Math.max(0, cut) * Math.cos(hue);
    const axisB = Math.max(0, cut) * Math.sin(hue);

    const coneL = (lightness + 0.3963377774 * axisA + 0.2158037573 * axisB) ** 3;
    const coneM = (lightness - 0.1055613458 * axisA - 0.0638541728 * axisB) ** 3;
    const coneS = (lightness - 0.0894841775 * axisA - 1.291485548 * axisB) ** 3;

    const linear = [
      4.0767416621 * coneL - 3.3077115913 * coneM + 0.2309699292 * coneS,
      -1.2684380046 * coneL + 2.6097574011 * coneM - 0.3413193965 * coneS,
      -0.0041960863 * coneL - 0.7034186147 * coneM + 1.707614701 * coneS,
    ];

    if (cut <= 0 || linear.every(channel => channel >= -1e-4 && channel <= 1.0001)) {
      return linear.map(channel => gamOf(Math.min(1, Math.max(0, channel))));
    }
  }
};

const worstOn = (rgb, grounds) =>
  Math.min(
    ...grounds.map(ground => contrastOf(rgb, Array.isArray(ground) ? ground : mixOf(rgb, ground.over, ground.tint))),
  );

function fitInk(hex, grounds, dark) {
  let rgb = rgbOf(hex);

  if (worstOn(rgb, grounds) >= INK_MIN) return hex;
  const [L0, chroma, hue] = oklchOf(rgb);

  for (let lightness = L0, step = 0; step < 160 && worstOn(rgb, grounds) < INK_MIN; step++) {
    lightness = Math.min(1, Math.max(0, lightness + (dark ? 0.004 : -0.004)));
    rgb = rgbOf(hexOf(fromOklch(lightness, chroma, hue)));
  }

  return hexOf(rgb);
}

/** A theme's inks, each fitted to where it is set as small text: the chat, the header, the sidebar's grey and the status
 *  bar (flat); muted on a bubble and a tool row too; the accent on the chat and the header; inline code on its tint;
 *  a PR's or a ticket's state on its chip's wash, the asking red on its own; syntax on the code block. */
function themeInks(theme) {
  const toRgb = hex => rgbOf(hex);
  const mix = (hexA, hexB, weight) => mixOf(toRgb(hexA), toRgb(hexB), weight);
  const ink = toRgb(theme.ink);

  const bg = toRgb(theme.bg);
  const panel = toRgb(theme.panel);
  const raise = toRgb(theme.raise);
  const side = toRgb(theme.crust);
  const bar = toRgb(theme.crust);

  const tool = theme.tok?.['--tool-bg'] ? toRgb(theme.tok['--tool-bg']) : mix(theme.raise, theme.panel, 0.6);
  const flat = [bg, panel, side, bar];
  const chips = [bg, panel, side];

  const [com, key, str, num, fn, cls, vr, meta] = theme.hl;

  const base = {
    muted: theme.muted,
    accent: theme.accent,
    'code-ink': theme.codeInk || num,
    needs: theme.needs,
    watch: theme.watch,
    idle: theme.idle,
    you: theme.you || theme.watch,
    'working-ink': theme.working,
    ...INK_BASE[theme.dark ? 'dark' : 'light'],
    'hl-com': com,
    'hl-key': key,
    'hl-str': str,
    'hl-num': num,
    'hl-fn': fn,
    'hl-cls': cls,
    'hl-var': vr,
    'hl-meta': meta,
  };

  const on = token =>
    token === 'muted'
      ? [...flat, raise, tool]
      : token === 'accent'
        ? [bg, panel]
        : token === 'code-ink'
          ? [bg, panel, raise].map(ground => mixOf(ink, ground, 0.08))
          : token.startsWith('hl-')
            ? [toRgb(theme.code)]
            : /^(pr|tk)-/.test(token)
              ? [...chips, ...chips.map(over => ({ tint: 0.12, over }))]
              : token === 'needs'
                ? [...flat, ...chips.map(over => ({ tint: 0.09, over }))]
                : flat;

  return Object.fromEntries(Object.entries(base).map(([token, hex]) => [token, fitInk(hex, on(token), theme.dark)]));
}

// Each theme a block of tokens under its own data-skin, set only beside its own appearance's data-theme (applySkin).
// Three classes deep, so it wins over :root and the dark block's two.
const skinTokens = theme => {
  const inks = themeInks(theme);

  return `--bg: ${theme.bg}; --panel: ${theme.panel}; --ink: ${theme.ink}; --muted: ${inks.muted}; --line: ${theme.line}; --accent: ${inks.accent}; --unread: ${theme.accent}; --ended: color-mix(in srgb, ${theme.muted} 70%, ${theme.bg});
    --user-bg: ${theme.raise}; --tool-bg: color-mix(in srgb, ${theme.raise} 60%, ${theme.panel}); --code-bg: ${theme.code}; --code-line: ${theme.line}; --inline-bg: color-mix(in srgb, ${theme.ink} 8%, transparent);
    --snip-claude: color-mix(in srgb, ${theme.ink} 82%, ${theme.panel}); --nocolor: ${theme.muted}; --term-bg: ${theme.code}; --term-sel: rgba(${rgbOf(theme.accent).join(', ')}, .3);   /* as xterm reads a colour: it parses no color-mix(), and drew no selection (2026-11-24) */
    --crust: ${theme.crust}; --bar: ${theme.crust}; --frame: ${theme.crust}; --hd-ink: ${theme.ink}; --hd-muted: ${inks.muted}; --hd-line: ${theme.line}; --hd-panel: ${theme.panel}; --hd-inline: color-mix(in srgb, ${theme.ink} 8%, transparent);
    --working: ${theme.working}; --idle: ${inks.idle}; --spend: ${theme.spend}; ${Object.entries(inks)
      .filter(([token]) => !['muted', 'accent', 'idle'].includes(token))
      .map(([token, value]) => `--${token}: ${value};`)
      .join(' ')}
    ${Object.entries(theme.tok || {})
      .map(([property, value]) => `${property}: ${value};`)
      .join(' ')}`; // a theme's own where the rule above would guess (Softened's)
};

// A light half under Settings › Appearance › Dark frame (2026-11-01, round XVII's D1): the frame its family's dark half
// — the window's ground that half's own, and what sits on it, the list and the status bar, in its tokens (the CSS's
// Ink block sets the grounds that read them). A family whose dark half is the board's own (Softened) has the CSS's.
// A card on a dark frame (2026-11-03, round XXII): their ground is the frame's a step towards the ink, the CSS's --step, so what
// is fitted to the frame alone is fitted again there. A light frame's step lies between two grounds already held.
const raisedInks = (theme, side) => {
  const inks = themeInks(theme);
  const step = mixOf(rgbOf(theme.ink), side, 0.06);
  const wash = (token, tint) => [step, { tint, over: step }];

  return Object.entries(inks)
    .filter(
      ([token]) => ['muted', 'needs', 'watch', 'idle', 'you', 'working-ink'].includes(token) || /^(pr|tk)-/.test(token),
    )
    .map(([token, ink]) => [
      token,
      fitInk(ink, /^(pr|tk)-/.test(token) ? wash(token, 0.12) : token === 'needs' ? wash(token, 0.09) : [step], true),
      ink,
    ])
    .filter(([, fitted, original]) => fitted !== original)
    .map(([token, ink]) => `--${token}: ${ink};`)
    .join(' ');
};

// `darkTheme`: a light half's dark frame — its family's dark half, none the board's own; the maker's draft, which is in
// no family, hands its own. Each rule [what follows the theme's selector, its declarations] (2026-12-03: an edit's are
// the difference of two, overCss).
const skinRules = (theme, darkTheme) => [
  ['', skinTokens(theme)],
  ...(theme.dark
    ? [[' #sessions', raisedInks(theme, rgbOf(theme.crust))]]
    : darkTheme
      ? [
          ['[data-frame="dark"]', `--frame: ${darkTheme.bg};`],
          [
            '[data-frame="dark"] :is(#sessions, #sbar, #rail)',
            `color-scheme: dark; ${skinTokens(darkTheme)} --side: var(--bg); --bar: var(--bg);`,
          ],
          ['[data-frame="dark"] #sessions', raisedInks(darkTheme, rgbOf(darkTheme.bg))],
        ]
      : [['[data-frame="dark"]', '--frame: #1e1e1c;']]),
];

const skinCss = (skin, theme, darkTheme = !theme.dark && SKINS[halfOf(famOf(skin), true)]) =>
  skinRules(theme, darkTheme)
    .map(([part, body]) => `:root:root[data-skin="${skin}"]${part} { ${body} }`)
    .join('\n');

/** A rule's declarations as {property: value}, its comments out. */
const declsOf = body =>
  Object.fromEntries(
    body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(';')
      .map(decl => decl.split(/:(.*)/s).map(side => side?.trim()))
      .filter(([property, value]) => property && value),
  );

document.head.append(
  Object.assign(document.createElement('style'), {
    id: 'skins',
    textContent: Object.entries(SKINS)
      .map(([skin, theme]) => skinCss(skin, theme))
      .join('\n'),
  }),
  Object.assign(document.createElement('style'), { id: 'madeSkins' }),
  Object.assign(document.createElement('style'), { id: 'editSkins' }),
  Object.assign(document.createElement('style'), { id: 'draftSkin' }),
);

// the board's own halves, every colour (OWN_SKINS has what a tile draws): the CSS's tokens; its terminal Black's sixteen
// in dark, Flashbang's (iTerm2's Light set) in light. What the CSS sets by hand where skinTokens would work it out is
// `tok`, `codeInk` and `you`, as Softened's are (2026-12-03), so a copy starts as the board shows it.
const OWN_FULL = {
  'own-dark': {
    bg: '#1c1c1a',
    panel: '#22221f',
    raise: '#2a2a27',
    crust: '#282825',
    ink: '#e6e4dc',
    muted: '#9d9c92',
    line: '#2e2e2b',
    accent: '#e08a68',
    working: '#d9a82a',
    idle: '#2f9e5b',
    needs: '#f36464',
    watch: '#45c8c8',
    spend: '#f28a3c',
    code: '#131312',
    hl: ['#808078', '#c678dd', '#98c379', '#d19a66', '#61afef', '#e5c07b', '#e06c75', '#8fa6c4'],
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
    codeInk: '#e0a284',
    you: '#4fb8a8',
    tok: {
      '--tool-bg': '#242422',
      '--code-line': '#30302c',
      '--inline-bg': 'rgba(255, 255, 255, 0.075)',
      '--snip-claude': '#c9c7bd',
      '--nocolor': '#66665f',
      '--ended': '#5d5d58',
      '--term-bg': '#121211',
      '--term-sel': 'rgba(224, 138, 104, 0.32)',
      '--unread': '#9c4426',
    },
  },
  'own-light': {
    bg: '#f1f0ec',
    panel: '#f5f4f0',
    raise: '#e5e3db',
    crust: '#dedcd6',
    ink: '#21211e',
    muted: '#5c5b54',
    line: '#d6d5cd',
    accent: '#ad5030',
    working: '#d9a82a',
    idle: '#116e3d',
    needs: '#a61e22',
    watch: '#066b6b',
    spend: '#e8782a',
    code: '#e7e5de',
    hl: ['#5f5e57', '#9c27a0', '#36722c', '#82560f', '#2560be', '#855e06', '#b5392c', '#536684'],
    proj: ['#3b7ddd', '#8a5cf6', '#2e9e6a', '#e5892a'],
    codeInk: '#9b3d1c',
    you: '#116a60',
    tok: {
      '--tool-bg': '#e9e8e2',
      '--code-line': '#d5d3ca',
      '--inline-bg': 'rgb(40 38 30 / 0.07)',
      '--snip-claude': '#42413b',
      '--nocolor': '#b3b3ac',
      '--ended': '#a1a19a',
      '--term-bg': '#eae8e2',
      '--term-sel': 'rgba(173, 80, 48, 0.28)',
      '--unread': '#9c4426',
    },
  },
};

// Your own themes (2026-11-28): the setup's `themes`, made in the board (theme-maker.js) — each a family `my-<id>`, its
// halves `my-<id>-dark` and `my-<id>-light` (a half not made, the board's own), after the board's in SKINS and
// FAMILIES, their tokens in a sheet of their own. Kept in prefs as heard (themesMade), so a reload wears yours from its
// first frame, before the snapshot says what the setup holds; one gone from the setup is let go, the board's own worn.
const MADE = 'my-';
// the setup's caps, server/setup.mjs's (2026-12-03: a 40 written out in each place): a name's letters, themes of yours
const THEME_NAME_MAX = 40;
const THEMES_MAX = 40;
let madeHeard = null;

// A copy in prefs read as the setup is (2026-12-03): a theme or an edit there that is not whole — an older page's, a
// hand's — is not worn, so a reload does not die on it before the snapshot says what the setup holds. The colours are
// server/setup.mjs's THEME_KEYS and THEME_LISTS.
const THEME_KEYS = 'bg panel raise crust ink muted line accent working idle needs watch spend code'.split(' ');
const THEME_LISTS = { hl: [8, 8], proj: [1, 12], ansi: [16, 16] };
const isMapOf = value => !!value && typeof value === 'object' && !Array.isArray(value);
const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);

const listOk = (key, list) =>
  Array.isArray(list) && list.length >= THEME_LISTS[key][0] && list.length <= THEME_LISTS[key][1] && list.every(isHex);

const halfWhole = half =>
  isMapOf(half) &&
  THEME_KEYS.every(key => isHex(half[key])) &&
  Object.keys(THEME_LISTS).every(key => listOk(key, half[key]));

const editPartOk = part =>
  isMapOf(part) &&
  Object.entries(part).every(([key, value]) =>
    THEME_KEYS.includes(key) ? isHex(value) : key in THEME_LISTS && listOk(key, value),
  );

const madeKept = themes =>
  Object.fromEntries(
    Object.entries(isMapOf(themes) ? themes : {}).filter(
      ([id, made]) =>
        /^[a-z0-9][a-z0-9-]{0,39}$/.test(id) &&
        typeof made?.name === 'string' &&
        !!made.name.trim() &&
        (made.dark || made.light) &&
        [made.dark, made.light].every(half => half == null || halfWhole(half)),
    ),
  );

const editsKept = edits =>
  Object.fromEntries(
    Object.entries(isMapOf(edits) ? edits : {}).filter(
      ([family, edit]) =>
        family in FAMILY_HALVES &&
        isMapOf(edit) &&
        ['dark', 'light'].every(half => edit[half] == null || editPartOk(edit[half])),
    ),
  );

function madeSync(given, heard = true) {
  const themes = madeKept(given);
  const json = JSON.stringify(themes);

  if (json === madeHeard) return false;
  madeHeard = json;

  for (const key of Object.keys(SKINS)) if (key.startsWith(MADE)) delete SKINS[key];
  for (const key of Object.keys(FAMILIES)) if (key.startsWith(MADE)) delete FAMILIES[key];

  for (const [id, made] of Object.entries(themes)) {
    const family = MADE + id;

    for (const half of ['dark', 'light']) {
      if (made[half]) {
        SKINS[`${family}-${half}`] = { ...made[half], name: `${made.name} ${half}`, dark: half === 'dark' };
      }
    }

    FAMILIES[family] = {
      name: made.name,
      dark: made.dark ? `${family}-dark` : 'own-dark',
      light: made.light ? `${family}-light` : 'own-light',
      made: id,
    };
  }

  $('#madeSkins').textContent = Object.entries(SKINS)
    .filter(([skin]) => skin.startsWith(MADE))
    .map(([skin, theme]) => skinCss(skin, theme))
    .join('\n');

  if (!heard) return true;
  prefs.themesMade = themes;
  if (!FAMILIES[prefs.theme]) prefs.theme = 'own';
  savePrefs();
  return true;
}

madeSync(prefs.themesMade, false);

// The board's themes as you changed them (2026-11-28): the setup's `edits`, {family: {dark?, light?}}, each half only
// the colours changed (a list whole). An edited half is `ed-<family>-<half>` in SKINS — the half as shipped, every
// colour (the board's own's from OWN_FULL, its projects' colours kept as set), the changes over it — and the family
// points at it; FAMILY_HALVES keeps what it shipped with, so Reset is the edit dropped. **It is worn over the half as
// shipped** (2026-12-03; a theme of its own before, every token worked out again): `over` names that half, applySkin
// keeps it the data-skin — the CSS's rules on it hold (the board's own's header, Black's ground) — and sets data-edit,
// and overCss sets only what the change moved. A family whose dark half changed frames its light one with it: that
// half an edit too, of nothing else. Kept in prefs as heard, as yours are.
const EDITED = 'ed-';
let editsHeard = null;

/** A half as the board ships it, every colour: a theme's own, else the board's own's. */
const shippedHalf = skin =>
  SKINS[skin] ||
  (OWN_FULL[skin] && {
    ...OWN_FULL[skin],
    name: `peixAIrada ${skin === 'own-dark' ? 'dark' : 'light'}`,
    dark: skin === 'own-dark',
    asSet: true,
  });

/** A family's half worn over the half it ships as (2026-12-03): only the tokens that differ from it, each where the
 *  shipped half sets it — the list and the status bar too, where the board's own's CSS sets its own —, so what the
 *  change did not reach stays as it ships, the CSS's hand-set tokens with it. `key` the half worn (an edit, the maker's
 *  draft of one), `theme` its colours, `dark` the family's dark half as worn, for a light half's dark frame. Both sides
 *  are worked out without what was set by hand (`tok`, `codeInk`, `you`): a change reaches what derives from it. */
function overCss(family, half, key, theme, dark) {
  const shipped = FAMILY_HALVES[family][half];
  const shippedDark = FAMILY_HALVES[family].dark;
  const bare = full => full && { ...full, tok: null, codeInk: null, you: null };
  // a light half's frame is its family's dark half only where it is a theme's own (Softened's): the board's own light's
  // is the CSS's, whatever the family
  const framer = half === 'light' && SKINS[shipped] ? dark || null : null;
  const wasDark = framer && framer !== SKINS[shippedDark] ? shippedHalf(shippedDark) : framer;

  const rules = (full, frame) =>
    new Map(skinRules(bare(full), bare(frame)).map(([part, body]) => [part, declsOf(body)]));

  const [was, now] = [rules(shippedHalf(shipped), wasDark), rules(theme, framer)];
  const frame = '[data-frame="dark"]';
  const framed = `${frame} :is(#sessions, #sbar, #rail)`; // skinRules' own key

  // [where, the rules that reach it there, in order]
  const places = /** @type {[string, string[]][]} */ (
    half === 'dark'
      ? [
          ['', ['']],
          [' #sessions', ['', ' #sessions']],
          [' #sbar', ['']],
        ]
      : [
          ['', ['']],
          [frame, [frame]],
          ...(now.has(framed)
            ? [
                [framed, ['', frame, framed]],
                [`${frame} #sessions`, ['', frame, framed, `${frame} #sessions`]],
              ]
            : []),
        ]
  );

  const at = `:root:root:root[data-edit="${key}"]`;

  return places
    .map(([part, from]) => {
      const reach = map => Object.assign({}, ...from.map(rule => map.get(rule) || {}));
      const [before, after] = [reach(was), reach(now)];
      const moved = Object.entries(after).filter(([property, value]) => before[property] !== value);

      return moved.length
        ? `${at}${part} { ${moved.map(([property, value]) => `${property}: ${value};`).join(' ')} }`
        : '';
    })
    .filter(Boolean)
    .join('\n');
}

function editSync(given, heard = true) {
  const edits = editsKept(given);
  const json = JSON.stringify(edits);

  if (json === editsHeard) return false;
  editsHeard = json;

  for (const key of Object.keys(SKINS)) if (key.startsWith(EDITED)) delete SKINS[key];

  for (const [family, halves] of Object.entries(FAMILY_HALVES)) {
    Object.assign(FAMILIES[family], halves);
    delete FAMILIES[family].edited;
  }

  for (const [family, edit] of Object.entries(edits)) {
    if (!FAMILY_HALVES[family]) continue;

    for (const half of ['dark', 'light']) {
      const shipped = shippedHalf(FAMILY_HALVES[family][half]);

      if (!shipped || !edit?.[half] || !Object.keys(edit[half]).length) continue;
      const key = `${EDITED}${family}-${half}`;

      // a half the family had from the board's own is its own once changed (2026-11-29): named for the family, not
      // *peixAIrada light*, so nothing says the family has none
      const named = !SKINS[FAMILY_HALVES[family][half]] && family !== 'own';

      SKINS[key] = {
        ...shipped,
        ...(named && { name: `${FAMILIES[family].name} ${half === 'dark' ? 'Dark' : 'Light'}` }),
        ...edit[half],
        // its hues changed, the projects wear them (2026-12-02): a half that kept them as set (asSet) did not
        ...(edit[half].proj && { asSet: false }),
        dark: half === 'dark',
        over: FAMILY_HALVES[family][half],
      };

      FAMILIES[family][half] = key;
      FAMILIES[family].edited = true;
    }

    // its dark half changed, a light half framed by it (a theme's own, not the board's) is worn over too, for its frame
    const light = FAMILY_HALVES[family].light;

    if (FAMILIES[family].dark !== FAMILY_HALVES[family].dark && FAMILIES[family].light === light && SKINS[light]) {
      SKINS[`${EDITED}${family}-light`] = { ...SKINS[light], over: light };
      FAMILIES[family].light = `${EDITED}${family}-light`;
    }
  }

  $('#editSkins').textContent = Object.keys(FAMILIES)
    .filter(family => FAMILIES[family].edited)
    .flatMap(family =>
      ['dark', 'light']
        .map(half => FAMILIES[family][half])
        .filter(skin => SKINS[skin]?.over)
        .map(skin =>
          overCss(family, SKINS[skin].dark ? 'dark' : 'light', skin, SKINS[skin], SKINS[FAMILIES[family].dark]),
        ),
    )
    .join('\n');

  if (!heard) return true;
  prefs.themeEdits = edits;
  savePrefs();
  return true;
}

editSync(prefs.themeEdits, false);

const sysDark = () => matchMedia('(prefers-color-scheme: dark)').matches; // macOS's, which the board follows only when asked

// A new look spreads from where it was asked for (2026-10-11, Telegram's theme switch): the change made inside a view
// transition, the new page revealed in a circle growing from that point over the old one. No point — a key — or no
// view transitions, or reduced motion: the change at once.
const centreOf = el => {
  const rect = el?.getBoundingClientRect();

  return rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
};

function revealFrom(pt, change) {
  if (!pt || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return null;
  }

  const radius = Math.hypot(Math.max(pt.x, innerWidth - pt.x), Math.max(pt.y, innerHeight - pt.y));
  const vt = document.startViewTransition(change);

  vt.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${pt.x}px ${pt.y}px)`, `circle(${radius}px at ${pt.x}px ${pt.y}px)`] },
        {
          duration: 460,
          easing: 'cubic-bezier(.2, .7, .2, 1)',
          pseudoElement: '::view-transition-new(root)',
          id: 'reveal-look',
        },
      );

      noteMotion(null, 'look');
    })
    .catch(() => {});

  return vt;
}

const isSkin = skin => !!SKINS[skin] || skin === 'own-dark' || skin === 'own-light';
const skinDarkOf = skin => (SKINS[skin] ? SKINS[skin].dark : skin === 'own-dark');

// A board from before the families (2026-11-01): the family of what it wore — following macOS, of the slot it showed,
// else of the other (a slot left empty was the board's own) —, the board's own for a theme gone (Osaka Jade,
// Ristretto); picked rather than followed, the appearance of the theme it wore. Frame › Ink became the dark frame,
// Stage went.
if (['skin', 'skinDark', 'skinLight', 'frame', 'headMark'].some(key => key in prefs)) {
  if (['skin', 'skinDark', 'skinLight'].some(key => key in prefs)) {
    const dark = sysDark();

    const worn = prefs.skinFollow
      ? [dark ? prefs.skinDark : prefs.skinLight, dark ? prefs.skinLight : prefs.skinDark]
      : [prefs.skin];

    prefs.theme = worn.map(famOf).find(Boolean) || 'own';
    if (!prefs.skinFollow && isSkin(prefs.skin)) prefs.look = skinDarkOf(prefs.skin) ? 'dark' : 'light';
  }

  if ('frame' in prefs) prefs.darkFrame = prefs.frame === 'ink';
  for (const key of ['skin', 'skinDark', 'skinLight', 'frame', 'headMark']) delete prefs[key]; // headMark: Capsule · Line until 2026-11-01
  savePrefs(); // once: the head's script reads these
}

if (!FAMILIES[prefs.theme]) prefs.theme = 'own';
if (!prefs.skinFollow && prefs.look !== 'dark' && prefs.look !== 'light') prefs.look = sysDark() ? 'dark' : 'light'; // picked, as macOS was
/** The appearance worn: macOS's while following it, else the one picked (prefs.look). */
const darkNow = () => (prefs.skinFollow ? sysDark() : prefs.look === 'dark');
let skinPreview; // the half the picker shows while it is up ('own-dark', 'own-light' or a theme), undefined when it is down
let draftWorn = null; // the maker's half while it is up (2026-11-28; theme-maker.js): its draft, or the board's own
/** What is worn now: the maker's draft, the picker's preview, else the theme's half in the appearance worn. */
const wornKey = () => draftWorn ?? skinPreview ?? halfOf(prefs.theme, darkNow());
/** The theme worn now, null for the board's own. */
const skinOn = () => (SKINS[wornKey()] ? wornKey() : null);
/** The appearance picked: auto (following macOS), dark or light. */
const lookMode = () => (prefs.skinFollow ? 'auto' : prefs.look === 'dark' ? 'dark' : 'light');
const skinLabel = skin => SKINS[skin]?.name || `peixAIrada ${skinDarkOf(skin) ? 'dark' : 'light'}`;
/** A half as a swatch draws it: its palette, the board's own's from OWN_SKINS. */
const swatchOf = skin => SKINS[skin] || OWN_SKINS[skin === 'own-dark' ? 'dark' : 'light'];

// A project's colour under a theme: the nearest of the theme's own hues, by the hue's angle; a grey, a black, a white
// and a colour the theme has no match for stay as set — as every colour does under a theme of the board's own (asSet).
const hueOf = hex => {
  const match = /^#([0-9a-f]{6})$/i.exec(hex || '');

  if (!match) return null;

  const packed = parseInt(match[1], 16);
  const [red, green, blue] = [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255].map(channel => channel / 255);
  const mx = Math.max(red, green, blue);
  const mn = Math.min(red, green, blue);
  const chroma = mx - mn;

  if (!chroma || chroma / (1 - Math.abs(mx + mn - 1)) < 0.15) return null;

  const sector =
    mx === red ? ((green - blue) / chroma) % 6 : mx === green ? (blue - red) / chroma + 2 : (red - green) / chroma + 4;

  return (sector * 60 + 360) % 360;
};

function skinColor(color) {
  const skin = skinOn();
  const hue = hueOf(color);

  if (!skin || hue === null || SKINS[skin].asSet) return color;

  let best = color;
  let bd = 1e9;

  for (const swatch of SKINS[skin].proj) {
    const swatchHue = hueOf(swatch);

    if (swatchHue === null) continue;
    const distance = Math.min(Math.abs(hue - swatchHue), 360 - Math.abs(hue - swatchHue));

    if (distance < bd) {
      bd = distance;
      best = swatch;
    }
  }

  return best;
}

// The frame (2026-11-01, round XV; every theme's, round XVII): the chat laid in a frame of its own appearance's shades
// (T3) — or, in light, Settings › Appearance › Dark frame (prefs.darkFrame; Frame › Ink, T5, until round XVII's D1,
// and Stage, T6, a paper frame round a dark chat, gone) a graphite one, the theme's dark half's. <html data-frame> is
// the frame's appearance, as data-theme is the chat's: what sits on the frame — the list, the status bar — reads it
// (the CSS's frame blocks, skinCss's), the rest data-theme.
/** The theme and its appearance on the root, and its name in the settings. The terminals and the board's colours
 *  follow (reskin). The app's window wears the appearance picked — its pages, its find bar, its ground — or macOS's
 *  while the board follows it, so the board's own media query still says macOS's then. */
let lookPosted;
let barPosted;

function applySkin() {
  const skin = wornKey();
  const root = document.documentElement;
  const look = skinDarkOf(skin) ? 'dark' : 'light';

  // an edit of one of the board's, or the maker's draft of one (2026-12-03): the half as shipped stays the data-skin, the
  // change over it (overCss)
  const over = SKINS[skin]?.over;

  root.dataset.theme = look;
  if (SKINS[over || skin]) root.dataset.skin = over || skin;
  else delete root.dataset.skin;
  if (over) root.dataset.edit = skin;
  else delete root.dataset.edit;
  root.dataset.frame = look === 'light' && prefs.darkFrame ? 'dark' : look;

  if (skin !== applySkin.worn) {
    const first = applySkin.worn === undefined;

    applySkin.worn = skin;
    if (!first) emit('skin:changed', skin); // not the load's own: nothing is drawn yet (2026-12-12)
  }

  const want = prefs.skinFollow ? null : prefs.look === 'dark';

  if (want !== lookPosted) {
    lookPosted = want;
    window.webkit?.messageHandlers?.hub?.postMessage({ type: 'appearance', dark: want });
  } // post is declared further down

  // a theme that asks for it (2026-11-16, Flashbang) paints the window's title bar its frame; none, macOS's own
  const bar = SKINS[skin]?.titlebar && root.dataset.frame === 'light' ? SKINS[skin].crust : null;

  if (bar !== barPosted) {
    barPosted = bar;
    window.webkit?.messageHandlers?.hub?.postMessage({ type: 'titlebar', color: bar });
  }

  showLook();
}

/** Settings › Appearance (2026-10-16; a switch, *follow macOS*, off by default before): Auto — the half of macOS's
 *  appearance — Dark or Light, whatever macOS shows; under it the theme worn, its two halves on one swatch, a click
 *  to ⌥⌘Y's grid (2026-11-28: every family a swatch there before, too many once the themes passed a dozen), and the
 *  dark frame, off in dark. */
function showLook() {
  const mode = lookMode();
  const wornFamily = prefs.theme;

  for (const button of document.querySelectorAll('#lookPick [data-look]')) {
    button.setAttribute('aria-checked', String(button.dataset.look === mode));
  }

  $('#lookSay').textContent = {
    auto: `Follows macOS, ${sysDark() ? 'dark' : 'light'} now`,
    dark: 'Dark, whatever macOS shows',
    light: 'Light, whatever macOS shows',
  }[mode];

  // the family worn, else (one of yours before the setup is read) the board's own, till it is
  const fam = FAMILIES[wornFamily] || FAMILIES.own;
  const [darkSwatch, lightSwatch] = [swatchOf(fam.dark), swatchOf(fam.light)];
  const button = $('#themeBtn');

  button.dataset.fam = FAMILIES[wornFamily] ? wornFamily : 'own';
  button.style.cssText = `--db:${darkSwatch.bg};--da:${darkSwatch.accent};--lb:${lightSwatch.bg};--la:${lightSwatch.accent}`;
  button.querySelector('span').textContent = fam.name;

  // the line under Theme (2026-11-28): which half shows when — never the name the button already says. A half named
  // for its family alone, or for its appearance (Gruvbox Light), is *its light half*; one with a name of its own its
  // own word (Dawn, Day, Latte); the board's own, in a family with no such half, its whole name.
  const halfSay = dark => {
    const look = dark ? 'dark' : 'light';
    const label = skinLabel(halfOf(FAMILIES[wornFamily] ? wornFamily : 'own', dark));
    const rest = label.startsWith(fam.name) ? label.slice(fam.name.length).trim() : label;

    return !rest || rest.toLowerCase() === look ? `its ${look} half` : rest;
  };

  const first = text => (text.startsWith('its ') ? `I${text.slice(1)}` : text);
  const now = halfSay(darkNow());
  const look = darkNow() ? 'dark' : 'light';

  $('#themeSay').textContent =
    mode === 'auto'
      ? `${first(now)} now; ${halfSay(!darkNow())} when macOS turns ${look === 'dark' ? 'light' : 'dark'}`
      : now.startsWith('its ')
        ? first(now)
        : now.startsWith('peixAIrada')
          ? `${now}: ${fam.name} has no ${look} half`
          : `${now}, its ${look} half`;

  // the dark frame: in light — off, with why, in dark
  const row = $('#frameRow');
  const say = row.querySelector('small');
  const off = darkNow();

  row.classList.toggle('off', off);
  $('#darkFrame').disabled = off;
  $('#darkFrame').checked = !!prefs.darkFrame;
  say.textContent = off ? say.dataset.off : say.dataset.d;
}

applySkin();

const reskin = () => {
  applySkin();
  for (const tm of [...terms, ...sp.minis.values()]) if (tm.xt) tm.xt.options.theme = xtTheme();
  redrawColors();
};

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', reskin);

// Auto: macOS's appearance picks the half; Dark or Light: that half, worn whatever macOS does next.
function setLook(mode, from = null) {
  if (mode === lookMode()) return;

  revealFrom(from, () => {
    prefs.skinFollow = mode === 'auto';
    if (mode !== 'auto') prefs.look = mode;
    savePrefs();
    reskin();
  });
}

$('#lookPick').addEventListener('click', event => {
  const button = event.target.closest('[data-look]');

  if (button) setLook(button.dataset.look, centreOf(button));
});

$('#darkFrame').addEventListener('change', event => {
  const on = event.target.checked;

  revealFrom(centreOf(event.target), () => {
    prefs.darkFrame = on;
    savePrefs();
    applySkin();
  });
});

// Settings' theme opens the grid in its place, and the grid closed — worn or not — brings Settings back (2026-11-28)
$('#themeBtn').addEventListener('click', () => {
  settingsOpen(false);
  themesOpen({ back: true });
});

// ⌥⌘Y: the grid, a tile a family. The arrows or a click move and the board behind follows, in its half of the
// appearance worn; ⏎ alone wears it (2026-11-28: a click wore it and closed the grid); Esc, or a click on the backdrop,
// puts back what was worn. A tile's ⋯ or a right-click is its menu (themeMenu). `want`: a family to select once drawn.
const themePick = { list: [], sel: 0, kept: false, back: false, want: null, spreading: null };

const miniSkin = (family, fam, index) => {
  const dark = darkNow();
  const swatch = swatchOf(halfOf(family, dark));
  const palette = swatch.proj;

  const card = (color, w1, w2, ask) =>
    `<i class="mc${ask ? ' ask' : ''}" style="--c:${color}"><u style="width:${w1}%"></u><u style="width:${w2}%"></u></i>`;

  const half =
    skinLabel(halfOf(family, dark))
      .replace(fam.name, '')
      .trim()
      .replace(/^(Dark|Light)$/, word => word.toLowerCase()) || (dark ? 'dark' : 'light'); // Day, Latte, light… — the board's own, its appearance

  return `<div class="tw${index === themePick.sel ? ' sel' : ''}"><button class="tt${index === themePick.sel ? ' sel' : ''}${fam.made ? ' mine' : ''}" data-i="${index}" style="--tbg:${swatch.bg};--tpn:${swatch.panel};--tcr:${swatch.crust};--tink:${swatch.ink};--tmu:${swatch.muted};--tnd:${swatch.needs};--thd:${palette[0]}">
      <span class="tshot"><span class="ml">${card(swatch.needs, 70, 45, 1)}${card(palette[1], 80, 55)}${card(palette[0], 60, 70)}${card(palette[2], 75, 40)}</span>
        <span class="mr"><span class="mh"><b></b></span><span class="mt"><u style="width:82%"></u><u style="width:64%"></u><u class="code" style="width:90%"></u><u style="width:48%"></u><s></s></span></span>
        <span class="sw">${[swatch.needs, swatch.working, swatch.idle, swatch.watch, swatch.accent, ...palette.slice(0, 3)].map(color => `<i style="background:${color}"></i>`).join('')}</span></span>
      <span class="nm"><span class="nmt">${esc(fam.name)}</span>${fam.edited ? '<i class="edited">edited</i>' : ''}${family === prefs.theme ? '<em>worn</em>' : ''}<small>${esc(half)}</small></span></button><button type="button" class="tmore" data-i="${index}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(fam.name)}: edit, duplicate, ${fam.made ? 'delete' : 'reset'}" title="Edit, duplicate, ${fam.made ? 'delete' : 'reset'} · a right-click too">${ICON.more}</button></div>`;
};

// Yours' last tile (2026-11-28): a theme of your own, the maker opened. One of the arrows' stops too (2026-11-29): `NEW_AT`
// is its place in `list`, no family, ⏎ on it the maker.
const NEW_AT = ['', null];

const newTile = index =>
  `<button class="tt new${index === themePick.sel ? ' sel' : ''}" type="button" id="themeNewTile" data-i="${index}"><span class="tshot"><b>+</b></span><span class="nm"><span class="nmt">New theme</span><small>from colours, a theme or a file</small></span></button>`;

const onNewTile = () => themePick.list[themePick.sel] === NEW_AT;

/** ＋'s: the grid put away for the maker, not Settings. */
function themeNew() {
  themePick.back = false; // the maker in its place, not Settings
  $('#themes').close();
  makerOpen();
}

/** The grid in two sections (2026-11-28): yours with ＋ at their end, then the board's — the board's first while you
 *  have none, by all you have, so typing never turns them round. Typed for, each keeps its matches and goes with none,
 *  and ＋ goes. `list` is the order shown, the arrows' and `sel`'s, ＋ in it as `NEW_AT` (2026-11-29). */
function themeSections(query = '') {
  const hits = Object.entries(FAMILIES).filter(
    ([, fam]) => !query || fuzzy([fam.name, skinLabel(fam.dark), skinLabel(fam.light)], query),
  );

  const own = { kind: 'own', name: 'Built in', list: hits.filter(([, fam]) => !fam.made) };
  const mine = { kind: 'mine', name: 'Yours', list: hits.filter(([, fam]) => fam.made), plus: !query };
  const sections = Object.values(FAMILIES).some(fam => fam.made) ? [mine, own] : [own, mine];

  return { sections, list: sections.flatMap(section => (section.plus ? [...section.list, NEW_AT] : section.list)) };
}

function themesRender() {
  const query = $('#themeq').value.trim().toLowerCase();
  const { sections, list } = themeSections(query);
  let index = 0;

  themePick.list = list;
  const want = themePick.want ? list.findIndex(([family]) => family === themePick.want) : -1;

  if (want >= 0) themePick.sel = want;
  themePick.want = null;
  themePick.sel = Math.max(0, Math.min(themePick.sel, list.length - 1));
  themeMenuClose();

  const html = sections
    .map(({ name, list: tiles, plus }) => {
      if (!tiles.length && !plus) return '';

      const empty =
        plus && !tiles.length
          ? '<div class="tempty">Themes you make, or import from a terminal or VS Code, show here.</div>'
          : '';

      return `<div class="tsec">${name}<span class="n">${tiles.length}</span></div>${tiles.map(([family, fam]) => miniSkin(family, fam, index++)).join('')}${plus ? newTile(index++) : ''}${empty}`;
    })
    .join('');

  // nothing typed for matches: the line alone, no ＋ (2026-11-28), and nothing to wear
  $('#themegrid').innerHTML = html || '<div class="none">no theme matches</div>';

  const [family, fam] = themePick.list[themePick.sel] || [];

  if (!fam && !onNewTile()) return void ($('#themenote').textContent = '');
  skinPreview = fam ? halfOf(family, darkNow()) : undefined; // ＋ is no theme: the board behind as it is worn

  $('#themenote').textContent = fam
    ? `${fam.name} — ⏎ or a double-click wears it`
    : 'New theme — ⏎ or a click opens the maker';

  $('#themehow').textContent = prefs.skinFollow
    ? 'following macOS: its dark half while macOS is dark, its light half while it is light'
    : `its ${darkNow() ? 'dark' : 'light'} half, whatever macOS shows · Settings › Appearance › Auto follows macOS`;

  $('#themegrid .tt.sel')?.scrollIntoView({ block: 'nearest' });
  reskin();
}

function themesOpen({ back = false } = {}) {
  const dlg = $('#themes');

  if (dlg.open) return;
  if (inApp) post({ type: 'focus' });
  themePick.kept = false;
  themePick.back = back;
  $('#themeq').value = '';

  themePick.sel = Math.max(
    0,
    themeSections().list.findIndex(([family]) => family === prefs.theme),
  );

  dlg.showModal();
  repostPane();
  themesRender();
  $('#themeq').focus();
}

// ⏎ wears what the grid is showing — at once: the circle is a theme's switch, not its wearing (2026-12-01).
function themeKeep() {
  const [family] = themePick.list[themePick.sel] || [];

  if (onNewTile()) return themeNew();
  if (!family) return;
  prefs.theme = family;
  savePrefs();
  themePick.kept = true;
  skinPreview = undefined;
  $('#themes').close();
  reskin(); // the close event comes a task later
}

// Another theme shown spreads over the board in a circle from its tile's centre (2026-12-01; main's circle, which a
// pick made, moved from the wearing to the switch): a click on another tile, an arrow — not a key held, whose repeats
// would cut each circle short. Typing, Esc and ⏎ change the board at once. `spreading`: the circle while it runs.
function themeShow(index, spread = true) {
  if (index === themePick.sel) return;
  const from = spread ? centreOf($(`#themegrid .tt[data-i="${index}"]`)) : null;

  themePick.sel = index;
  const vt = revealFrom(from, () => $('#themes').open && themesRender());

  themePick.spreading = vt;
  vt?.finished.finally(() => themePick.spreading === vt && (themePick.spreading = null)).catch(() => {});
}

/** A tile clicked: the second of a double-click on the one selected wears it, else it is shown. */
function themeTileClick(button, detail) {
  // a double-click is ⏎ on it (2026-11-29): the first click selected and showed it, the second wears it. By the click's
  // count, not dblclick: each click redraws the grid, so dblclick's tile is out of it and never bubbles here
  if (detail === 2 && +button.dataset.i === themePick.sel) return themeKeep();

  // a click is the arrows' move: selected and shown behind, the keys back in the box for ⏎ (2026-11-28)
  themeShow(+button.dataset.i);
  $('#themeq').focus({ preventScroll: true });
}

$('#themes').addEventListener('close', () => {
  themePick.spreading?.skipTransition(); // a circle still growing ends with the grid, not round what replaced it
  themeMenuClose();
  skinPreview = undefined;
  reskin();

  if (themePick.back) {
    themePick.back = false;
    settingsOpen();
  }
});

$('#themes').addEventListener('click', event => {
  if (event.target.closest('#thmenu')) return;
  if (event.target === event.currentTarget) return event.currentTarget.close();

  const more = event.target.closest('.tmore');
  const was = thMenu.family;

  if (themeMenuClose() && !more) return; // a click away puts the menu away, and only that
  if (more) return was === themePick.list[+more.dataset.i]?.[0] || themeMenu(+more.dataset.i);

  if (event.target.closest('#themeNewTile')) return themeNew();

  const button = event.target.closest('.tt[data-i]');

  if (!button) return;

  themeTileClick(button, event.detail);
});

// While a circle grows (460 ms) the page's pointer is the transition's: Chrome hit-tests its root, so a click on the
// next tile, or a double-click's second, lands on <html> — `pointer-events: none` on ::view-transition changes nothing
// (2026-11-30). Such a click is the grid's part under the pointer, found by its box: a ⋯ first, it lies over its tile.
document.addEventListener(
  'click',
  event => {
    if (event.target !== document.documentElement || !themePick.spreading || !$('#themes').open) return;

    const hit = selector =>
      [...$('#themegrid').querySelectorAll(selector)].find(node => {
        const rect = node.getBoundingClientRect();

        return (
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        );
      });

    const under = hit('.tmore') || hit('.tt[data-i]');

    if (!under) return;
    event.stopPropagation();
    if (under.matches('.tmore')) themeMenu(+under.dataset.i);
    else if (under.id === 'themeNewTile') themeNew();
    else themeTileClick(under, event.detail);
  },
  true,
);

// a tile pressed keeps the keys in the box: no focus ring on it, no flicker out of the box (WebKit gives a button none)
$('#themegrid').addEventListener('mousedown', event => {
  if (event.button === 0 && event.target.closest('.tt[data-i], .tmore')) event.preventDefault();
});

// a right-click on a tile is its menu, at the pointer; nowhere else in the grid is a menu
$('#themegrid').addEventListener('contextmenu', event => {
  const tile = event.target.closest('.tw')?.querySelector('.tt[data-i]');

  event.stopPropagation();
  if (!tile) return;
  event.preventDefault();
  themeMenu(+tile.dataset.i, { x: event.clientX, y: event.clientY });
});

$('#themegrid').addEventListener('scroll', () => themeMenuClose(), { passive: true });

// A theme's menu (2026-11-28; the buttons above the grid before): its ⋯, a right-click on it, ⇧F10 or the menu key. Yours:
// Edit…, Duplicate, Delete…; the board's: Edit…, Duplicate as yours, and Reset to the original once changed. Delete and
// Reset ask in the menu first, Keep closing it. In the grid, not #ctxm: the grid is modal, and #ctxm under it.
const thMenu = { family: null, rows: [], at: null };

function themeMenuRows(family, ask) {
  const fam = FAMILIES[family];

  if (ask) {
    const [verb, sub, act] =
      ask === 'delete'
        ? ['Delete', 'From your setup: the app and every browser', themeDrop]
        : ['Reset', `Your changes go: ${fam.name} as the board has it`, themeReset];

    return [
      { t: `${verb} ${fam.name}`, warn: true, sub, fn: () => act(family) },
      { t: 'Keep', fn: themeMenuClose }, // the menu away, nothing done (2026-11-29; back to its rows before)
    ];
  }

  const last = fam.made
    ? [{ hr: true }, { t: 'Delete…', warn: true, fn: () => themeMenuShow(family, 'delete') }]
    : fam.edited
      ? [{ hr: true }, { t: 'Reset to the original…', fn: () => themeMenuShow(family, 'reset') }]
      : [];

  return [
    { t: 'Edit…', n: EDIT_KEY, fn: () => themeEdit(family) },
    { t: fam.made ? 'Duplicate' : 'Duplicate as yours', fn: () => themeDuplicate(family) },
    ...last,
  ];
}

/** The menu of the tile at `index` — at the pointer, else below its ⋯. Opening it selects nothing (2026-11-28): the
 *  board behind stays on the theme selected, the menu acts on its own tile's. */
function themeMenu(index, at = null) {
  const [family] = themePick.list[index] || [];

  if (!family) return;
  themeMenuClose();
  const more = $(`#themegrid .tmore[data-i="${index}"]`);
  const rect = more?.getBoundingClientRect();

  themeMenuShow(family, null, at || (rect && { x: rect.left - 4, y: rect.bottom + 6 }));
  more?.setAttribute('aria-expanded', 'true'); // its ⋯ shown while the menu is up
}

function themeMenuShow(family, ask = null, at = thMenu.at) {
  const menu = $('#thmenu');
  const box = $('#themes').getBoundingClientRect();

  Object.assign(thMenu, { family, rows: themeMenuRows(family, ask), at });
  menu.innerHTML = thMenu.rows.map(ctxRow).join('');

  menu.classList.toggle(
    'wide',
    thMenu.rows.some(row => row.sub),
  );

  menu.hidden = false;
  const [width, height] = [menu.offsetWidth, menu.offsetHeight];

  menu.style.left = `${Math.max(8, Math.min((at?.x ?? box.left + 40) - box.left, box.width - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min((at?.y ?? box.top + 60) - box.top, box.height - height - 8))}px`;
  menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}

/** The menu put away, the keys back in the box; false when it was not up. */
function themeMenuClose() {
  const menu = $('#thmenu');

  if (menu.hidden) return false;
  menu.hidden = true;
  thMenu.family = null;
  $('#themegrid .tmore[aria-expanded="true"]')?.setAttribute('aria-expanded', 'false');
  if ($('#themes').open) $('#themeq').focus({ preventScroll: true });
  return true;
}

// a click in the menu is the menu's alone: a row that asks draws the menu again, and the grid's handler, seeing a button
// no longer in it, took it for a click away and put the question away with it (2026-11-28)
$('#thmenu').addEventListener('click', event => {
  const button = event.target.closest('button[data-i]');

  event.stopPropagation();
  if (button) thMenu.rows[+button.dataset.i]?.fn?.();
});

/** After the menu's change, the grid on the tile selected before it — the theme worn if that one went. */
function themeStay(family) {
  // the grid closed while the setup was asked (2026-12-02): drawn, it would preview a tile on a board left wearing it
  if (!$('#themes').open) return;
  themePick.want = FAMILIES[family] ? family : prefs.theme;
  themesRender();
}

$('#thmenu').addEventListener('keydown', event => {
  const rows = [...$('#thmenu').querySelectorAll('button:not(:disabled)')];
  const at = rows.indexOf(document.activeElement);
  const step = { ArrowDown: 1, ArrowUp: -1, Home: -at, End: rows.length - 1 - at }[event.key];

  if (step === undefined) return;
  event.preventDefault();
  rows[(at + step + rows.length) % rows.length]?.focus();
});

/** In the maker: one of yours to change, or one of the board's — its changes over the shipped (makerOpen's `built`). */
function themeEdit(family) {
  const fam = FAMILIES[family];

  if (!fam) return;
  themeMenuClose();
  themePick.back = false; // the maker in its place, not Settings
  $('#themes').close();
  makerOpen(fam.made ? { edit: fam.made } : { built: family });
}

/** A copy among yours, as it is worn now — a half that is the board's own stays so, unless the theme has none of its
 *  own (peixAIrada) — named for it. */
async function themeDuplicate(family) {
  const fam = FAMILIES[family];
  const themes = { ...(state.config.themes?.custom || {}) };
  const was = themePick.list[themePick.sel]?.[0];

  themeMenuClose();

  if (Object.keys(themes).length >= THEMES_MAX) {
    return ($('#themenote').textContent = `${THEMES_MAX} themes is the most — delete one first`);
  }

  const names = new Set(Object.values(themes).map(theme => theme.name));
  // the name cut to leave its suffix room (2026-12-03): cut after, a long name's every copy was the name itself, and
  // the loop never ended
  const copyName = suffix => `${fam.name.slice(0, THEME_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
  let name = copyName(' copy');

  for (let count = 2; names.has(name); count++) name = copyName(` copy ${count}`);
  let id = slugOf(name);

  for (let count = 2; themes[id]; count++) id = `${slugOf(name)}-${count}`;
  const own = !SKINS[fam.dark] && !SKINS[fam.light];
  const copyOf = skin => (own || SKINS[skin] ? fullOf(skin) : null);

  if (await putThemes({ custom: { [id]: { name, dark: copyOf(fam.dark), light: copyOf(fam.light) } } }, $('#themeq'))) {
    themeStay(was);
  }
}

/** One of yours gone from the setup — the board's own worn if it was this one (madeSync). */
async function themeDrop(family) {
  const id = FAMILIES[family]?.made;
  const was = themePick.list[themePick.sel]?.[0];

  themeMenuClose();
  if (!id) return;
  if (await putThemes({ custom: { [id]: null } }, $('#themeq'))) themeStay(was);
}

/** One of the board's as it ships: its edit gone from the setup. */
async function themeReset(family) {
  const was = themePick.list[themePick.sel]?.[0];

  themeMenuClose();
  if (await putThemes({ edits: { [family]: null } }, $('#themeq'))) themeStay(was);
}

$('#themeq').addEventListener('input', () => {
  themePick.sel = 0;
  themesRender();
});

/** ↑↓ to the tile above or below as drawn — the nearest across, the next row past a section's head — ←→ along the
 *  order shown, from one section into the next. */
function themeStep(key) {
  const along = { ArrowRight: 1, ArrowLeft: -1 }[key];

  if (along) return Math.max(0, Math.min(themePick.list.length - 1, themePick.sel + along));

  const tiles = [...$('#themegrid').querySelectorAll('.tt[data-i]')].map(tile => ({
    index: +tile.dataset.i,
    rect: tile.getBoundingClientRect(),
  }));

  const here = tiles.find(tile => tile.index === themePick.sel)?.rect;

  if (!here) return themePick.sel;
  const down = key === 'ArrowDown';
  const past = tiles.filter(({ rect }) => (down ? rect.top > here.bottom - 1 : rect.bottom < here.top + 1));

  if (!past.length) return themePick.sel;
  const top = (down ? Math.min : Math.max)(...past.map(({ rect }) => rect.top));
  const mid = rect => rect.left + rect.width / 2;

  return past
    .filter(({ rect }) => Math.abs(rect.top - top) < 2)
    .reduce((best, tile) => (Math.abs(mid(tile.rect) - mid(here)) < Math.abs(mid(best.rect) - mid(here)) ? tile : best))
    .index;
}

// Edit… is ⌘E on a Mac, where ⌃E in the box is the line's end (2026-12-03: either took it), Ctrl+E elsewhere
const ON_MAC = /^Mac/.test(navigator.platform);
const EDIT_KEY = ON_MAC ? '⌘E' : 'Ctrl+E';

$('#themeq').addEventListener('keydown', event => {
  if (/^Arrow(Up|Down|Left|Right)$/.test(event.key)) {
    event.preventDefault();
    themeShow(themeStep(event.key), !event.repeat);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    themeKeep();
  } else if ((ON_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey) && !event.altKey && event.code === 'KeyE') {
    event.preventDefault();
    themeEdit(themePick.list[themePick.sel]?.[0]);
  } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault();
    themeMenu(themePick.sel);
  }
});

// Esc on the page itself: a dialog (the picker, the project editor) or the settings popover closes,
// and the key is *taken* — preventDefault, so WebKit reports it handled. An Esc the page leaves alone climbs to the
// app's window, which in full screen takes it to leave full screen: the picker closed and the window shrank with it
// (2026-09-20). A <dialog>'s own Esc does not
// count as handled, hence closing it here, in the capture phase, before anything else sees the key. With nothing to
// close the key is not touched: the filter boxes and the rename box have their own Esc, and full screen keeps its.
// A countdown to a chat's resume is something to close too (2026-10-07), outside a terminal.
// With the pane up an Esc pressed on one of its pages is the shell's, which calls hotEscape() instead; one pressed here
// reaches the page (2026-10-14: the shell swallowed it too, and claude's drawer beside a page never heard its Esc), and
// outside a terminal or a box — which keep their own — it is hotEscape()'s as well: the chat tab back.
document.addEventListener(
  'keydown',
  event => {
    if (event.key !== 'Escape' || event.metaKey || event.ctrlKey || event.altKey) return;

    if (renderBoard.held) {
      cdEnd(false);
      event.preventDefault();
      event.stopPropagation();
      return;
    } // a card in the hand goes back first (2026-11-02)

    let took = false;
    const dlg = /** @type {HTMLDialogElement} */ (document.querySelector('dialog[open]'));

    if (dlg?.id === 'settings' && event.target === $('#sq') && $('#sq').value) {
      $('#sq').value = '';
      settingsFind();
      took = true;
    } // a search let go first
    else if (dlg?.id === 'room' && chatEscape()) {
      took = true;
    } // the chat's panel: a question, the people first
    else if (dlg?.id === 'tpaint' && paintEscape()) {
      took = true;
    } // painting: the colour open put away first (2026-11-28)
    else if (dlg?.id === 'pick' && agentEscape()) {
      took = true;
    } // ⌥⌘N's agent list shut, the chats back (2026-11-06)
    else if (dlg?.id === 'themes' && themeMenuClose()) {
      took = true;
    } // a theme's menu put away first (2026-11-28)
    else if (dlg) {
      dlg.close();
      took = true;
    } else if (
      skillsOn() &&
      !(/** @type {Element} */ (event.target).closest?.('input, textarea, select, [contenteditable], .tbody'))
    ) {
      if (!skEdEscape()) skClose();
      took = true;
    } // Skills gives the column back (2026-12-12); its box empties first (skills.js), the editor stops first (skill-edit.js)
    else if (
      state.paneVisible &&
      !(/** @type {Element} */ (event.target).closest?.('input, textarea, select, [contenteditable], .tbody'))
    ) {
      took = hotEscape();
    }

    if (!took) return;
    event.preventDefault();
    event.stopPropagation();
  },
  true,
);
