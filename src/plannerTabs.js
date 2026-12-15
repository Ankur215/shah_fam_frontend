// The switch for the Daily Planner's Notes and Reminders tabs. They are off: the
// Notebook keeps notes and reminders together instead. To turn them back on, set
// REACT_APP_NOTES_AND_REMINDERS=on where the app is built (for example in
// .env.local) and rebuild. Turning them off only hides them: notes, reminders
// and their sharing stay as they are.
export function notesAndRemindersOn() {
  return process.env.REACT_APP_NOTES_AND_REMINDERS === 'on';
}

const SWITCHED_TABS = ['Notes', 'Reminders'];

// The Daily Planner's tabs, in order. They live here rather than in
// NotesReminders.js so the app shell can name them without loading that page.
// The Notebook tab is its own module (Notebook.js); the planner only shows it.
export const MAIN_VIEWS = ['Notebook', 'Notes', 'Reminders', 'Habits'];
export const FIRST_MAIN_VIEW = MAIN_VIEWS[0];

// What the Daily Planner is for, as Your access describes it.
export function plannerDescription() {
  return notesAndRemindersOn()
    ? 'Keep notebooks, write notes, keep reminder lists, and track daily habits.'
    : 'Keep notebooks of notes and reminders, and track daily habits.';
}

// The Sharing page's sections while Notes and Reminders are off: those two are
// not offered (Notebooks has its own section). Existing shares are kept, and show
// again when the tabs are on. `shares` is the reply of GET /api/section-shares.
const SWITCHED_SHARING_SECTIONS = ['notes', 'reminders'];

export function plannerSharing(shares) {
  if (notesAndRemindersOn()) return shares;
  const offered = (id) => !SWITCHED_SHARING_SECTIONS.includes(id);
  return {
    ...shares,
    sections: shares.sections.filter(offered),
    given: shares.given.filter((share) => offered(share.section)),
    received: shares.received.filter((share) => offered(share.section)),
  };
}

// Whether a Daily Planner tab ('Notebook', 'Notes', 'Reminders' or 'Habits') is offered.
export function plannerTabOn(tab) {
  return notesAndRemindersOn() || !SWITCHED_TABS.includes(tab);
}
