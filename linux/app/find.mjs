// Find on a page beside a chat. The board's own box cannot be over it, so this one is, in the same corner and on the same
// word. ⏎ and Shift+⏎ step, Esc closes it. Mac: mac/Sources/FindBar.swift.
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import WebKit from 'gi://WebKit?version=6.0';

const OPTIONS = WebKit.FindOptions.CASE_INSENSITIVE | WebKit.FindOptions.WRAP_AROUND;
const MOST = 1000; // counted no further

export class Find {
  #view = null;
  #count = 0;
  #heard = [];
  key = null; // the page it is over

  /** `word(text)`: the board's word, when it changes here; `shut(key)`: closed, the keys to go back. */
  constructor({ overlay, word, shut }) {
    this.overlay = overlay;
    this.shut = shut;
    this.entry = new Gtk.SearchEntry({ placeholder_text: 'On this page', hexpand: true, width_chars: 10 });
    this.said = new Gtk.Label({ css_classes: ['numeric', 'dim-label'] });

    const step = (icon, tip, does) => {
      const button = new Gtk.Button({
        icon_name: icon,
        tooltip_text: tip,
        css_classes: ['flat'],
        focus_on_click: false,
      });

      button.connect('clicked', does);
      return button;
    };

    this.bar = new Gtk.Box({
      spacing: 4,
      css_classes: ['toolbar', 'card', 'background'],
      halign: Gtk.Align.END,
      valign: Gtk.Align.START,
      visible: false,
    });

    this.bar.append(this.entry);
    this.bar.append(this.said);
    this.bar.append(step('go-up-symbolic', 'The match above · Shift+⏎', () => this.step(-1)));
    this.bar.append(step('go-down-symbolic', 'The match below · ⏎', () => this.step(1)));
    this.bar.append(step('window-close-symbolic', 'Close · Esc', () => this.close()));
    overlay.add_overlay(this.bar);

    this.entry.connect('search-changed', () => {
      word(this.entry.text);
      this.#look();
    });

    this.entry.connect('activate', () => this.step(1));

    // before the entry's own: Esc would only empty it, and Shift+⏎ is ⏎ to it
    const keys = new Gtk.EventControllerKey({ propagation_phase: Gtk.PropagationPhase.CAPTURE });

    keys.connect('key-pressed', (_, value, _code, state) => {
      if (value === Gdk.KEY_Escape) this.close();
      else if (value === Gdk.KEY_Return && state & Gdk.ModifierType.SHIFT_MASK) this.step(-1);
      else return false;
      return true;
    });

    this.bar.add_controller(keys);
  }

  get held() {
    return this.key && this.bar.get_focus_child() ? this.key : null;
  }

  open(key, view, place, text) {
    if (this.key !== key) this.close({ keys: false });
    this.key = key;
    this.#view = view;

    if (!this.#heard.length) {
      const finder = view.get_find_controller();

      this.#heard = [
        finder.connect('counted-matches', (_, count) => {
          this.#count = count;
          this.#say();
        }),
        finder.connect('failed-to-find-text', () => {
          this.#count = 0;
          this.#say();
        }),
      ];
    }

    this.put(place);
    this.bar.visible = true;
    if (text) this.entry.text = text;
    this.entry.grab_focus(); // …its words selected
    this.#look();
  }

  /** In the page's top right corner. */
  put({ left, top, width }) {
    this.bar.margin_end = Math.max(0, this.overlay.get_width() - left - width + 14);
    this.bar.margin_top = top + 8;
  }

  #look() {
    if (!this.#view) return;

    const finder = this.#view.get_find_controller();

    if (!this.entry.text) {
      finder.search_finish();
      this.said.label = '';
      return;
    }

    finder.count_matches(this.entry.text, OPTIONS, MOST);
    finder.search(this.entry.text, OPTIONS, MOST);
  }

  #say() {
    this.said.label = !this.entry.text ? '' : this.#count ? String(this.#count) : 'None';
  }

  step(dir) {
    if (!this.key) return;
    if (dir < 0) this.#view.get_find_controller().search_previous();
    else this.#view.get_find_controller().search_next();
  }

  close({ keys = true } = {}) {
    if (!this.key) return;

    const { key } = this;
    const finder = this.#view.get_find_controller();

    for (const id of this.#heard) finder.disconnect(id);
    finder.search_finish();
    this.#heard = [];
    this.#view = null;
    this.key = null;
    this.bar.visible = false;
    if (keys) this.shut(key);
  }
}
