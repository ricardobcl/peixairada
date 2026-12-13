// ---- the people in the PRs of the chats in view ----------------------------------------------------------------
// (2026-09-29). The chats in view give their PRs' people (the server's prPeople: author, reviewers, commenters,
// pushers; you and bots out), merged by login, the newest interaction first. One picked is prefs.person (the list's
// bar, graphite.js; a row of faces in the status bar until 2026-12-13): the list, its counts and its timeline narrow
// to the chats whose PRs have that person; the person leaving the view lets go. A filter still applies on top.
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
