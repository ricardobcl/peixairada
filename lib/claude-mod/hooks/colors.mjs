// What the cards wear in a terminal: a ground of their own and inks fitted to it, for the board's dark look and its light
// one. Claude Code's theme is not asked: its own `dark` and `light` have no ground to stand on. Every ink that says a word
// reads at 4.5:1 or more on what it stands on (test/slack-words.test.mjs).
const DARK = {
  ink: '#ebe7df',
  dim: '#a09b91',
  faint: '#6d6961', // lines and the light that is off, no words
  card: '#24221f',
  card2: '#2f2c28', // on the card: a pill, a button, the message under the pointer
  code: '#f0a08a',
  codeOn: '#37302b',
  men: '#8ab8f0', // somebody named, and a link
  menOn: '#22344a',
  you: '#f2cf6b',
  youOn: '#4a3d18',
  ok: '#5cc98f',
  warn: '#e0a04a',
  bad: '#f0958a',
  prod: '#b9a6f5', // production, wherever it is named
  go: '#1f7f55', // the green of what sends
  goInk: '#ffffff',
  plate: '#3d3a34', // a goal's, dark in both as the board's page has it (goal-plate.css)
  plateInk: '#f4f2ec',
  flag: '#f2c14a',
};

const LIGHT = {
  ink: '#21211e',
  dim: '#5f5c55',
  faint: '#a5a199',
  card: '#e9e6df',
  card2: '#dedad1',
  code: '#a03a1e',
  codeOn: '#e7e1d8',
  men: '#1c5a9f',
  menOn: '#dce8f5',
  you: '#6f4f00',
  youOn: '#f7e6b0',
  ok: '#0f6538',
  warn: '#7f5000',
  bad: '#a3271b',
  prod: '#5a3db3',
  go: '#1a7f52',
  goInk: '#ffffff',
  plate: '#21211e',
  plateInk: '#fbfaf7',
  flag: '#f2c14a',
};

// a person's own, with white on it: the same in both
export const HUES = ['#2f6fb0', '#a8452f', '#2a7a5f', '#8a4fa8', '#a83e6c', '#666a2d', '#4b5bb8', '#8a5a2b'];

export const colorsOf = dark => (dark ? DARK : LIGHT);
