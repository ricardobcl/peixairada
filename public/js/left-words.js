// ---- words you have not sent, over a reload and a quit (2026-12-31) -----------------------------------------------------
// An update loads the page again by itself, and one that changes the app quits it by itself too. What you wrote in a box
// and did not send is in sessionStorage, which lives as long as the web view, and in the app in localStorage as well,
// read when the web view is a new one. In a browser a new tab begins without them.
const leftStores = () => (inApp ? [sessionStorage, localStorage] : [sessionStorage]);

/** What was kept under `name`, or null. */
function leftWords(name) {
  try {
    return JSON.parse(
      leftStores()
        .map(store => store.getItem(name))
        .find(Boolean) || 'null',
    );
  } catch (error) {
    console.error(name, error); // not ours, or no storage here: nothing is remembered
    return null;
  }
}

/** `value` kept under `name`, or nothing any more (null). */
function leaveWords(name, value) {
  try {
    for (const store of leftStores()) {
      if (value === null) store.removeItem(name);
      else store.setItem(name, JSON.stringify(value));
    }
  } catch (error) {
    console.error(name, error); // full, or none here: the words are this page's alone
  }
}
