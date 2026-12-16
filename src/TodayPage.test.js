import { act, fireEvent, render, screen, within } from '@testing-library/react';
import TodayPage from './TodayPage';
import { localDateString } from './dates';

function respond(data, status = 200) {
  return Promise.resolve({ ok: status < 400, status, text: () => Promise.resolve(JSON.stringify(data)), json: () => Promise.resolve(data) });
}

const shift = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateString(date);
};
const today = localDateString();
// A date in an earlier year that falls `days` from today (for yearly events).
const yearsAgo = (days, years = 30) => `${Number(shift(days).slice(0, 4)) - years}${shift(days).slice(4)}`;

const ROUTES = {
  '/api/important-dates': [{ id: 1, title: 'Moved into our home', date: yearsAgo(5, 3), repeatYearly: true }],
  '/api/reminders': [
    { id: 1, title: 'Pay electricity bill', due_date: shift(-2), is_completed: false },
    { id: 2, title: 'Call grandma', due_date: today, is_completed: false },
    { id: 3, title: 'Book dentist', due_date: shift(4), is_completed: false },
    { id: 4, title: 'Done already', due_date: today, is_completed: true },
  ],
  '/api/habits': [
    { id: 1, name: 'Walk', schedule_type: 'daily', start_date: shift(-30), completed_dates: [today], entries: [], is_archived: false, pauses: [] },
    { id: 2, name: 'Read', schedule_type: 'daily', start_date: shift(-30), completed_dates: [], entries: [], is_archived: false, pauses: [] },
    { id: 3, name: 'Old habit', schedule_type: 'daily', start_date: shift(-30), completed_dates: [], entries: [], is_archived: true, pauses: [] },
  ],
  '/api/notes': [{ id: 1, title: 'Grandma recipes', updated_at: `${today}T10:00:00`, is_locked: false }],
};

function mockApi(overrides = {}) {
  global.fetch = jest.fn((url) => {
    const path = url.split('?')[0];
    if (path in overrides) return overrides[path];
    return respond(ROUTES[path] || []);
  });
}

const members = [
  { id: 1, firstName: 'Asha', lastName: 'Patel', dateOfBirth: yearsAgo(2) },
  { id: 2, firstName: 'Late', lastName: 'Uncle', dateOfBirth: yearsAgo(1, 80), isDeceased: true },
];

test('shows what needs attention today, from real records only', async () => {
  mockApi();
  const onOpen = jest.fn();
  render(<TodayPage familyName="Patel Family" members={members} onOpen={onOpen} onOpenAccess={jest.fn()}
    access={{ family: true, notes: true, medical: false, travel: false }} />);

  expect(screen.getByRole('heading', { name: 'Today', level: 1 })).toBeInTheDocument();
  const coming = await screen.findByRole('region', { name: 'Coming up' });
  expect(await within(coming).findByText('Birthday: Asha Patel')).toBeInTheDocument();
  expect(within(coming).getByText('In 2 days')).toBeInTheDocument();
  // A birthday opens the members list (App shows its Family members tab).
  fireEvent.click(within(coming).getByText('Birthday: Asha Patel'));
  expect(onOpen).toHaveBeenLastCalledWith('members');
  expect(within(coming).getByText('Moved into our home')).toBeInTheDocument();
  // No birthdays for family members who have passed away.
  expect(within(coming).queryByText(/Late Uncle/)).not.toBeInTheDocument();

  const reminders = screen.getByRole('region', { name: 'Reminders' });
  expect(within(reminders).getByText('2 due, 1 overdue')).toBeInTheDocument();
  expect(within(reminders).getByText('Pay electricity bill')).toBeInTheDocument();
  expect(within(reminders).queryByText('Book dentist')).not.toBeInTheDocument();
  expect(within(reminders).queryByText('Done already')).not.toBeInTheDocument();

  const habits = screen.getByRole('region', { name: 'Habits today' });
  expect(within(habits).getByText('1 of 2 done')).toBeInTheDocument();
  expect(within(habits).queryByText('Old habit')).not.toBeInTheDocument();

  // Sections this account cannot open are neither shown nor loaded.
  expect(screen.queryByRole('region', { name: 'Medical' })).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalledWith(expect.stringContaining('/api/medical'));

  fireEvent.click(within(reminders).getByRole('button', { name: /Reminders ›/ }));
  expect(onOpen).toHaveBeenCalledWith('Reminders');
  fireEvent.click(within(screen.getByRole('region', { name: 'Recent notes' })).getByRole('button', { name: /Grandma recipes/ }));
  expect(onOpen).toHaveBeenCalledWith('Notes', 'Grandma recipes');
});

test('says when a section has nothing today or could not be loaded', async () => {
  mockApi({ '/api/reminders': respond([]), '/api/habits': respond({ error: 'Down' }, 503) });
  render(<TodayPage familyName="Patel Family" members={[]} onOpen={jest.fn()} onOpenAccess={jest.fn()}
    access={{ family: false, notes: true, medical: false, travel: false }} />);
  expect(await within(screen.getByRole('region', { name: 'Reminders' })).findByText('Nothing due today.')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Habits today' })).getByText('Could not load this right now.')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Coming up' })).not.toBeInTheDocument();
});

test('updates the displayed date, greeting, and date-specific data after midnight', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 4, 23, 59, 30));
  mockApi();

  try {
    render(<TodayPage familyName="Patel Family" members={[]} onOpen={jest.fn()} onOpenAccess={jest.fn()}
      access={{ family: false, notes: false, medical: false, travel: true }} />);
    expect(await screen.findByText('No trips yet.')).toBeInTheDocument();
    expect(screen.getByText('Friday, December 4')).toBeInTheDocument();
    expect(screen.getByText('Good evening — here’s what’s happening in Patel Family.')).toBeInTheDocument();

    await act(async () => {
      jest.advanceTimersByTime(60000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('Saturday, December 5')).toBeInTheDocument();
    expect(screen.getByText('Good morning — here’s what’s happening in Patel Family.')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('date=2026-12-05'));
  } finally {
    jest.useRealTimers();
  }
});

test('lists reminders due in notebooks with those in lists, each opening its own tab', async () => {
  mockApi({ '/api/notebook-reminders': respond([
    { id: 1, title: 'Refill tablets', notebook_id: 4, block_id: 'b1', due_date: today, is_completed: false },
    { id: 2, title: 'Later', notebook_id: 4, block_id: 'b1', due_date: shift(3), is_completed: false },
  ]) });
  const onOpen = jest.fn();
  render(<TodayPage familyName="Patel Family" members={[]} onOpen={onOpen} onOpenAccess={jest.fn()}
    access={{ family: false, notes: true, medical: false, travel: false }} />);
  const reminders = screen.getByRole('region', { name: 'Reminders' });
  // Same id as a list reminder (Pay electricity bill is 1), shown apart.
  expect(await within(reminders).findByText('3 due, 1 overdue')).toBeInTheDocument();
  expect(within(reminders).getByText('Pay electricity bill')).toBeInTheDocument();
  expect(within(reminders).queryByText('Later')).not.toBeInTheDocument();
  fireEvent.click(within(reminders).getByRole('button', { name: /Refill tablets/ }));
  expect(onOpen).toHaveBeenLastCalledWith('Notebook');
  fireEvent.click(within(reminders).getByRole('button', { name: /Call grandma/ }));
  expect(onOpen).toHaveBeenLastCalledWith('Reminders');
});

test('says the reminders could not load when the notebook reminders fail', async () => {
  mockApi({ '/api/notebook-reminders': respond({ error: 'Down' }, 503) });
  render(<TodayPage familyName="Patel Family" members={[]} onOpen={jest.fn()} onOpenAccess={jest.fn()}
    access={{ family: false, notes: true, medical: false, travel: false }} />);
  expect(await within(screen.getByRole('region', { name: 'Reminders' })).findByText('Could not load this right now.'))
    .toBeInTheDocument();
});
