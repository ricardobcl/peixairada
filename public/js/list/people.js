// ---- the people in the PRs of the chats in view ----------------------------------------------------------------
// (2026-09-29). The chats in view give their PRs' people (the server's prPeople: author, reviewers, commenters,
// pushers; you and bots out), merged by login, the newest interaction first. One picked is prefs.person — a face in
// the status bar (renderPeople; away for a day, 2026-12-13) or a row of the list bar's Filter (list/bar.js) —: the
// list, its counts and its timeline narrow to the chats whose PRs have that person; the same face again, or the person
// leaving the view, lets go. A filter still applies on top. The faces are the list's, as its bar is: away while Space,
// Skills or Loops has its place (the CSS), since Space shows every chat.
function peopleOf(chats) {
  const by = new Map();

  for (const session of chats) {
    for (const pr of session.prs || []) {
      for (const person of pr.people || []) {
        const had = by.get(person.login) || {
          login: person.login,
          avatar: person.avatar,
          at: '',
          did: new Set(),
          chats: new Set(),
        };

        had.avatar ||= person.avatar;
        if (String(person.at) > had.at) had.at = String(person.at);
        for (const role of person.did) had.did.add(role);
        had.chats.add(session.id);
        by.set(person.login, had);
      }
    }
  }

  return [...by.values()].sort((left, right) => right.at.localeCompare(left.at));
}

const hasPerson = (session, login) =>
  (session.prs || []).some(pr => (pr.people || []).some(person => person.login === login));

/** Whether the chats are narrowed to prefs.person: only while one of these chats has them — until GitHub's faces come
 *  back, every chat shows. */
const personIn = chats => !!prefs.person && chats.some(session => hasPerson(session, prefs.person));

/** The person the chats in view are narrowed to, let go of once GitHub has answered for every PR in view and none has
 *  them (2026-10-03: after a server restart no PR has its people until gh answers, and the person you had narrowed to
 *  was cleared — and saved cleared — on the first snapshot). Whether the chats are narrowed to them. */
function personNow(chats) {
  const known = chats.every(session => (session.prs || []).every(pr => pr.people != null));

  if (prefs.person && known && !peopleOf(chats).some(person => person.login === prefs.person)) {
    prefs.person = null;
    savePrefs();
  }

  return personIn(chats); // narrowed to them only while they are in view: until the people come back, every chat shows
}

/** The faces in the status bar (#sbPeople), of the chats in view: GitHub's mark, then each person a button, the one
 *  the chats are narrowed to pressed. Folded at first (prefs.peopleCompact): the mark alone, which unfolds them, beside
 *  the face the chats are narrowed to, so the filter stays in sight. The markup is the people alone — the faces are
 *  images —; who is pressed, the fold and every title are set after the draw, in place, so a click keeps the nodes: the
 *  ring eases on and the faces fold away. Whether the chats are narrowed (personNow). */
function renderPeople(chats) {
  const here = personNow(chats);
  const box = $('#sbPeople');
  const people = peopleOf(chats);
  const compact = prefs.peopleCompact !== false;

  setHtml(
    box,
    people.length
      ? `<button type="button" class="pgh">${ICON.github}</button>${people.map(person => `<button type="button" data-login="${esc(person.login)}">${faceHtml(person)}</button>`).join('')}`
      : '',
  );

  box.hidden = !people.length;
  box.classList.toggle('compact', compact);
  box.classList.toggle('on', here);

  // under the pointer a title is the tip's (tip.js): written only when it is news
  const say = (el, said) => {
    if ((el.dataset.tip ?? el.title) !== said) el.title = said;
  };

  const mark = /** @type {HTMLElement} */ (box.querySelector('.pgh'));

  if (mark) {
    mark.setAttribute('aria-expanded', String(!compact));

    say(
      mark,
      `${people.length} ${people.length === 1 ? 'person' : 'people'} on the PRs of the chats in view — click to ${compact ? 'show' : 'fold'} their faces`,
    );
  }

  /** @type {NodeListOf<HTMLElement>} */ (box.querySelectorAll('button[data-login]')).forEach((el, index) => {
    const person = people[index];
    const on = person.login === prefs.person;
    const count = person.chats.size;

    el.setAttribute('aria-pressed', String(on));

    say(
      el,
      `${person.login} — ${[...person.did].join(', ')} · in ${count} chat${count === 1 ? '' : 's'} — click to ${on ? 'show every chat again' : 'show only those'}`,
    );
  });

  return here;
}

$('#sbPeople').addEventListener('click', event => {
  const target = /** @type {Element} */ (event.target);

  if (target.closest('.pgh')) {
    prefs.peopleCompact = prefs.peopleCompact === false;
    savePrefs();
    renderBoard();
    return;
  }

  const button = /** @type {HTMLElement} */ (target.closest('button[data-login]'));

  if (!button) return;
  prefs.person = prefs.person === button.dataset.login ? null : button.dataset.login;
  savePrefs();
  renderBoard();
  if (prefs.person) showList(); // a hidden list shows what was narrowed
});
