// The Daily Planner with its Notes and Reminders tabs switched off (plannerTabs.js).
// Other test files run with them on (setupTests.js).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GlobalSearch from './GlobalSearch';
import HelpPage from './HelpPage';
import NotesReminders from './NotesReminders';
import SectionSharing from './SectionSharing';
import YourAccess from './YourAccess';
import TodayPage from './TodayPage';
import { plannerTabOn } from './plannerTabs';
import useReminderNotifications from './reminderNotifications';

function respond(data) {
  return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(data)), json: () => Promise.resolve(data) });
}

const fetchedUrls = () => global.fetch.mock.calls.map(([url]) => url);

beforeEach(() => {
  delete process.env.REACT_APP_NOTES_AND_REMINDERS;
  global.fetch = jest.fn(() => respond([]));
});

afterEach(() => {
  jest.resetAllMocks();
});

test('Notes and Reminders are off unless the build turns them on', () => {
  expect(['Notebook', 'Notes', 'Reminders', 'Habits'].filter(plannerTabOn)).toEqual(['Notebook', 'Habits']);
  process.env.REACT_APP_NOTES_AND_REMINDERS = 'on';
  expect(['Notebook', 'Notes', 'Reminders', 'Habits'].filter(plannerTabOn)).toEqual(['Notebook', 'Notes', 'Reminders', 'Habits']);
});

test('the Daily Planner offers only Notebook and Habits, and opens Notebook for a Notes link', async () => {
  render(<NotesReminders startView="Notes" />);
  const nav = screen.getByRole('navigation', { name: 'Notes and reminders navigation' });
  expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['Notebook', 'Habits']);
  expect(within(nav).getByRole('button', { name: 'Notebook' })).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('navigation', { name: 'Notebook sections' })).toBeInTheDocument();
});

test('Quick Add makes a notebook even though Notes and Reminders do not load', async () => {
  global.fetch = jest.fn((url, options) => respond(options?.method === 'POST' ? { id: 3 } : []));
  render(<NotesReminders createRequest={{ kind: 'notebook', at: 1 }} />);
  await waitFor(() => expect(global.fetch.mock.calls.filter(([url, options]) =>
    url === '/api/notebooks' && options?.method === 'POST')).toHaveLength(1));
});

test('Quick Add for a reminder opens New reminder in the Notebook', async () => {
  render(<NotesReminders createRequest={{ kind: 'reminder', at: 1 }} />);
  const dialog = within(await screen.findByRole('dialog', { name: 'New reminder' }));
  expect(dialog.getByText('No notebook has a reminders section yet.')).toBeInTheDocument();
  expect(fetchedUrls()).not.toContain('/api/reminders');
});

test('the Daily Planner loads nothing for the tabs that are off', async () => {
  global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
  render(<NotesReminders />);
  await waitFor(() => expect(fetchedUrls()).toContain('/api/notebooks'));
  expect(fetchedUrls().filter((url) => /\/api\/(notes|reminders|reminder-lists)\b/.test(url))).toEqual([]);
  // Only the Notebook's own error shows, not one for notes and reminders.
  expect(await screen.findByText(/Could not load notebooks/)).toBeInTheDocument();
  expect(screen.queryByText(/Could not load notes and reminders/)).not.toBeInTheDocument();
});

test('a remembered Notes tab opens Notebook instead', async () => {
  window.localStorage.setItem('shahFamily.notes.view', JSON.stringify('Starred'));
  render(<NotesReminders />);
  expect(within(screen.getByRole('navigation', { name: 'Notes and reminders navigation' }))
    .getByRole('button', { name: 'Notebook' })).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('navigation', { name: 'Notebook sections' })).toBeInTheDocument();
});

test('the Today page shows notebook reminders, not list reminders or recent notes', async () => {
  global.fetch = jest.fn((url) => respond(url === '/api/notebook-reminders'
    ? [{ id: 1, title: 'Refill tablets', notebook_id: 4, block_id: 'b1', due_date: '2020-01-01', is_completed: false }] : []));
  const onOpen = jest.fn();
  render(<TodayPage familyName="Test Family" members={[]} onOpen={onOpen} onOpenAccess={jest.fn()}
    access={{ family: false, notes: true, medical: false, travel: false }} />);
  const reminders = screen.getByRole('region', { name: 'Reminders' });
  expect(await within(reminders).findByText('Refill tablets')).toBeInTheDocument();
  fireEvent.click(within(reminders).getByRole('button', { name: /Notebook ›/ }));
  expect(onOpen).toHaveBeenCalledWith('Notebook');
  expect(screen.queryByText('Recent notes')).not.toBeInTheDocument();
  expect(fetchedUrls()).not.toContain('/api/reminders');
  expect(fetchedUrls()).not.toContain('/api/notes');
});

test('search looks through notebooks but not notes or reminders', async () => {
  render(<GlobalSearch access={{ notes: true }} members={[]} onOpen={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /search everything/i }));
  fireEvent.change(within(screen.getByRole('dialog', { name: 'Search everything' })).getByRole('searchbox'),
    { target: { value: 'rice' } });
  await waitFor(() => expect(fetchedUrls()).toContain('/api/notebooks'));
  expect(fetchedUrls()).not.toContain('/api/notes');
  expect(fetchedUrls()).not.toContain('/api/reminders');
});

test('Help describes Notebook but not Notes or Reminders', () => {
  render(<HelpPage accessPages={['notes']} onOpenSection={jest.fn()} onOpenAccess={jest.fn()} onOpenSharing={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Open Notebook' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Open Notes' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Open Reminders' })).not.toBeInTheDocument();
  // Questions answered for notebooks, not for the tabs that are off.
  expect(screen.getAllByText('How do I add a reminder?')).toHaveLength(1);
  expect(screen.getByText(/it has a Reminders section\). To add another, choose Sections › Reminders section/)).toBeInTheDocument();
  expect(screen.queryByText(/choose \+ Reminder List/)).not.toBeInTheDocument();
  expect(screen.getByText('Where did a deleted notebook or reminder go?')).toBeInTheDocument();
  expect(screen.queryByText('Where did a deleted note or reminder go?')).not.toBeInTheDocument();
  expect(screen.queryByText('What if I forget a note password?')).not.toBeInTheDocument();
});

test('Your access lists the Daily Planner as Notebook and Habits', () => {
  render(<YourAccess role="user" accessPages={['notes']} onClose={jest.fn()} />);
  const planner = screen.getByRole('heading', { name: 'Daily Planner' }).closest('article');
  expect(within(planner).getByText('Keep notebooks of notes and reminders, and track daily habits.')).toBeInTheDocument();
  expect(within(within(planner).getByRole('list', { name: 'Daily Planner parts' })).getAllByRole('listitem')
    .map((item) => item.textContent.replace(': available', '').replace('✓', '').trim())).toEqual(['Notebook', 'Habits']);
});

test('Sharing offers notebooks and hides notes and reminder lists', async () => {
  const info = (label, icon, color, noun) => ({ label, icon, color, noun, viewOnly: false });
  global.fetch = jest.fn(() => respond({
    sections: ['notebooks', 'notes', 'reminders', 'habits'],
    sectionInfo: {
      notebooks: info('Notebooks', '❏', 'teal', 'notebooks and the reminders in them'),
      notes: info('Notes', '✎', 'blue', 'notes'),
      reminders: info('Reminders', '◷', 'amber', 'reminders and reminder lists'),
      habits: info('Habits', '✓', 'green', 'habits'),
    },
    given: [
      { id: 1, section: 'notebooks', userId: 3, name: 'Mira', permission: 'view' },
      { id: 2, section: 'reminders', userId: 3, name: 'Mira', permission: 'edit' },
    ],
    received: [
      { id: 3, section: 'notebooks', userId: 4, name: 'Ravi', permission: 'edit' },
      { id: 4, section: 'notes', userId: 4, name: 'Ravi', permission: 'view' },
    ],
  }));
  render(<SectionSharing onClose={jest.fn()} />);
  const planner = within(within(await screen.findByRole('region', { name: 'Your sections' }))
    .getByRole('group', { name: 'Daily Planner' }));
  expect(planner.getAllByRole('listitem').map((item) => item.querySelector('strong').textContent))
    .toEqual(['Everything in Daily Planner', 'Notebooks', 'Habits']);
  expect(planner.getByText('Notebooks and the reminders in them · Shared with Mira (can view)')).toBeInTheDocument();
  const received = within(screen.getByRole('region', { name: 'Shared with you' }));
  expect(received.getByText('Ravi’s Notebooks')).toBeInTheDocument();
  expect(received.queryByText('Ravi’s Notes')).not.toBeInTheDocument();
});

test('only reminders in notebooks notify', async () => {
  window.localStorage.setItem('shahFamily.reminders.notificationSettings', JSON.stringify({ inApp: true, missedSummary: false }));
  global.Notification = jest.fn();
  global.Notification.permission = 'denied';
  function Notifier() {
    useReminderNotifications(true, jest.fn());
    return null;
  }
  try {
    const { unmount } = render(<Notifier />);
    await waitFor(() => expect(fetchedUrls()).toContain('/api/notebook-reminders'));
    expect(fetchedUrls()).not.toContain('/api/reminders');
    unmount();
  } finally {
    delete global.Notification;
  }
});
