// What every web view of the window shares: addresses, stores, downloads, and a word said to a page.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import WebKit from 'gi://WebKit?version=6.0';
import { fileName } from './rules.mjs';
import { log } from './server.mjs';

const PORTS = { http: 80, https: 443 };

/** An address in its parts, or null: what the rules read. */
export function parsed(address) {
  try {
    const uri = GLib.Uri.parse(address, GLib.UriFlags.PARSE_RELAXED);
    const scheme = uri.get_scheme().toLowerCase();

    return {
      scheme,
      host: (uri.get_host() || '').toLowerCase(),
      port: uri.get_port() > 0 ? uri.get_port() : (PORTS[scheme] ?? 0),
      path: uri.get_path(),
    };
  } catch {
    return null; // not an address
  }
}

/** Opened by the desktop's own choice for it. */
export function openOutside(address, window) {
  new Gtk.UriLauncher({ uri: address }).launch(window, null, (launcher, result) => {
    try {
      launcher.launch_finish(result);
    } catch (error) {
      log(`open: ${parsed(address)?.scheme}: ${error.message}`);
    }
  });
}

/** A name in the downloads folder nothing has yet. */
function freeName(suggested) {
  const dir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) || GLib.get_home_dir();
  const [stem, ext] = fileName(suggested);
  let path = GLib.build_filenamev([dir, `${stem}${ext}`]);

  for (let count = 1; GLib.file_test(path, GLib.FileTest.EXISTS); count++) {
    path = GLib.build_filenamev([dir, `${stem} (${count})${ext}`]);
  }

  return path;
}

/** `session`'s downloads kept in the downloads folder, over nothing, those `may(view)` lets: every one there is comes by
 *  here, a link's, a script's and an answer's alike. `tell(what, name, more)`: 'saved' at a path, 'failed' for a reason,
 *  or 'refused', the name its site's. */
export function keepDownloads(session, { may, tell }) {
  session.connect('download-started', (_, download) => {
    let failed = null;

    if (!may(download.get_web_view())) {
      const site = parsed(download.get_request().get_uri())?.host || 'a page';

      log(`download: one from ${site} not asked for, not saved`);
      download.cancel();
      return tell('refused', site);
    }

    download.connect('decide-destination', (_download, suggested) => {
      download.set_destination(freeName(suggested));
      return true;
    });

    download.connect('failed', (_download, error) => {
      failed = error;
    });

    download.connect('finished', () => {
      const path = download.get_destination();
      const name = path ? GLib.path_get_basename(path) : 'A file';

      if (!failed) return void (path && tell('saved', name, path));
      if (failed.matches(WebKit.DownloadError, WebKit.DownloadError.CANCELLED_BY_USER)) return;
      log(`download: ${failed.message}`);
      tell('failed', name, failed.message);
    });
  });

  return session;
}

/** A store on disk of its own, by name. */
export const storeAt = name =>
  WebKit.NetworkSession.new(
    GLib.build_filenamev([GLib.get_user_data_dir(), 'peixairada', name]),
    GLib.build_filenamev([GLib.get_user_cache_dir(), 'peixairada', name]),
  );

Gio._promisify(WebKit.WebView.prototype, 'evaluate_javascript', 'evaluate_javascript_finish');
Gio._promisify(WebKit.CookieManager.prototype, 'add_cookie', 'add_cookie_finish');

/** `script` run in `view`'s page: what it came to, or undefined when it threw. */
export async function said(view, script) {
  try {
    const value = await view.evaluate_javascript(script, -1, null, null, null);

    if (value.is_boolean()) return value.to_boolean();
    return value.is_null() || value.is_undefined() ? undefined : value.to_string();
  } catch (error) {
    log(`a page's script: ${error.message}`);
    return undefined;
  }
}
