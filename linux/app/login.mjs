// The window at login: an entry in XDG's autostart folder, made of the launcher's own, which the menu's switch puts there
// and takes away. https://specifications.freedesktop.org/autostart-spec/latest/. Mac: its login item is the server's alone.
import GLib from 'gi://GLib';
import { atLogin, loginEntry } from './rules.mjs';

/** A file's text, or '' when there is none to read. */
function read(file) {
  try {
    return new TextDecoder().decode(GLib.file_get_contents(file)[1]);
  } catch {
    return ''; // not there: no launcher installed, or no start at login
  }
}

export class Login {
  #entry;
  #file;

  constructor(id) {
    this.#entry = loginEntry(read(GLib.build_filenamev([GLib.get_user_data_dir(), 'applications', `${id}.desktop`])));
    this.#file = GLib.build_filenamev([GLib.get_user_config_dir(), 'autostart', `${id}.desktop`]);
  }

  /** Whether there is a launcher to make one of: without `scripts/service.sh install` there is none. */
  get can() {
    return !!this.#entry;
  }

  get on() {
    return atLogin(read(this.#file));
  }

  set(on) {
    if (!on) {
      if (read(this.#file) && GLib.unlink(this.#file)) throw new Error(`${this.#file} could not be removed`);
      return;
    }

    GLib.mkdir_with_parents(GLib.path_get_dirname(this.#file), 0o700);
    GLib.file_set_contents(this.#file, this.#entry);
  }
}
