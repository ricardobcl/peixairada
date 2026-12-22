// The app's icons, each a folder of mac/icon: the first is the one worn unless the setup's `icon` names another. The page
// draws them by hand (public/js/app-icon.js). mac/build.sh asks for the one picked, compile.sh for all of them:
//   node lib/app-icon.mjs [--all]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const APP_ICONS = ['thinking', 'breath', 'surface', 'spinnaker'];

/** The icon a setup asks for: the default for none, and for a name this board does not have. */
export const iconOf = value => (APP_ICONS.includes(value) ? value : APP_ICONS[0]);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--all') console.log(APP_ICONS.join('\n'));
  else {
    const { CONFIG_FILE } = await import('../server/env.mjs');
    let picked = null;

    try {
      picked = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')).icon;
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`${CONFIG_FILE}: ${error.message} (the default icon, then)`);
    }

    console.log(iconOf(picked));
  }
}
