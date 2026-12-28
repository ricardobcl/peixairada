// ---- an answer written in a thread's card (2026-12-28) -----------------------------------------------------------------
// The board's own card of a thread (slack-cards.js) has a box to answer it in: yours, not Claude's, and sent as a draft is,
// at a second press that says where it goes, by the same one call through Claude's connector (the server's slack/send.mjs).
// Words not sent are kept for this tab (sessionStorage), and go once the server says theirs went, a reload in between or
// not.
const SLACK_ANSWERS = 'peixairada-slack-answers';
const slka = { words: new Map(), no: new Map() }; // chat:thread → {text, at}, and why the last press sent nothing

try {
  slka.words = new Map(JSON.parse(sessionStorage.getItem(SLACK_ANSWERS) || '[]'));
} catch (error) {
  console.error('slack answers', error); // not ours, or no storage here: none is remembered
}

const answerId = (session, card) => `${session?.id}:${card.key}`;
const answerOf = (session, key) => (session?.slackAnswers || []).find(answer => answer.key === key) || null;

function answerKeep(id, text) {
  slka.words.delete(id);
  if (text) slka.words.set(id, { text, at: Date.now() });

  try {
    sessionStorage.setItem(SLACK_ANSWERS, JSON.stringify([...slka.words].slice(-20)));
  } catch (error) {
    console.error('slack answers', error); // full, or none here: the words are this page's alone
  }
}

/** What is written for a thread, less what went. */
function answerText(session, card) {
  const id = answerId(session, card);
  const words = slka.words.get(id);
  const sent = answerOf(session, card.key)?.sent;

  if (words && sent && Date.parse(sent.at) > words.at) answerKeep(id, '');
  return slka.words.get(id)?.text || '';
}

/** Under the box: where the answer stands, and what can be done with it; '' while there is none. */
function answerFoot(session, card) {
  const id = answerId(session, card);
  const answer = answerOf(session, card.key);
  const written = !!answerText(session, card).trim();

  if (answer?.sending) return cardGoing(card);
  const { error: no, maybe = answer?.maybe } = slka.no.get(id) || answer || {};
  const wrong = no ? cardSay(no, ' no') : '';

  if (written) {
    return slkd.sure === id ? wrong + cardSure(card, maybe) : wrong + cardButton('sure', 'Send', ' go');
  }

  return answer?.sent
    ? `${cardSay(`✓ Sent ${new Date(answer.sent.at).toTimeString().slice(0, 5)}`)}${answer.sent.link ? cardButton('sent', 'Open', ' word') : ''}`
    : wrong;
}

async function answerSend(session, card) {
  const id = answerId(session, card);

  slkd.sure = null;
  slka.no.delete(id);

  try {
    await api('POST', '/api/slack/answer', { chat: session.id, key: card.key, text: answerText(session, card) });
    answerKeep(id, '');
  } catch (error) {
    slka.no.set(id, sendWrong(error));
  }

  draftsDraw();
}

/** What a press in its foot does. */
const answerDoes = (session, card) => ({
  sure: () => (slkd.sure = answerId(session, card)),
  unsure: () => (slkd.sure = null),
  send: () => void answerSend(session, card),
  sent: () => slackAsk({ chat: session.id, url: answerOf(session, card.key).sent.link }),
});

/** Its words changed: not those you said yes to. */
function answerEdit(session, card, text) {
  slkd.sure = null;
  slka.no.delete(answerId(session, card));
  answerKeep(answerId(session, card), text);
}
