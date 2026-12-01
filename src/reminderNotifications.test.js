import { render, waitFor } from '@testing-library/react';
import useReminderNotifications, { remindersToNotify } from './reminderNotifications';
import { localDateString } from './dates';

function response(data) {
  return { ok: true, status: 200, text: async () => JSON.stringify(data) };
}

const now = new Date(2026, 4, 10, 10, 0, 30);
const at = (hours, minutes) => `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
const reminder = (overrides) => ({
  id: 1, title: 'Call home', due_date: '2026-05-10', due_time: at(10, 0),
  is_completed: false, snoozed_until: null, ...overrides,
});

test('notifies reminders that just came due, once each', () => {
  const notified = new Set();
  const due = remindersToNotify([reminder()], now, notified);
  expect(due.map(({ reminder: item }) => item.title)).toEqual(['Call home']);
  notified.add(due[0].key);
  expect(remindersToNotify([reminder()], now, notified)).toEqual([]);
});

test('skips future, long-overdue, completed, and date-only reminders', () => {
  const reminders = [
    reminder({ id: 1, due_time: at(10, 5) }),
    reminder({ id: 2, due_time: at(9, 0) }),
    reminder({ id: 3, is_completed: true }),
    reminder({ id: 4, due_time: null }),
  ];
  expect(remindersToNotify(reminders, now, new Set())).toEqual([]);
});

test('notifies again when a snooze ends', () => {
  const notified = new Set([`1-${new Date(2026, 4, 10, 9, 0).getTime()}`]);
  const snoozed = reminder({ due_time: at(9, 0), snoozed_until: new Date(2026, 4, 10, 10, 0).toISOString() });
  expect(remindersToNotify([snoozed], now, notified)).toHaveLength(1);
});

function Notifier({ enabled }) {
  useReminderNotifications(enabled);
  return null;
}

test('the app-level notifier shows a browser notification for a due reminder', async () => {
  const shown = [];
  global.Notification = jest.fn(function Notification(title, options) { shown.push({ title, ...options }); });
  global.Notification.permission = 'granted';
  const dueNow = new Date(Date.now() - 30000);
  const dueTime = `${String(dueNow.getHours()).padStart(2, '0')}:${String(dueNow.getMinutes()).padStart(2, '0')}:00`;
  global.fetch = jest.fn(() => Promise.resolve(response([
    reminder({ due_date: localDateString(dueNow), due_time: dueTime, description: 'Ask about Sunday' }),
  ])));
  try {
    const { unmount } = render(<Notifier enabled />);
    await waitFor(() => expect(shown).toEqual([expect.objectContaining({ title: 'Call home', body: 'Ask about Sunday' })]));
    unmount();
  } finally {
    delete global.Notification;
  }
});

test('the notifier does nothing until notifications are allowed', async () => {
  global.Notification = jest.fn();
  global.Notification.permission = 'default';
  global.fetch = jest.fn(() => Promise.resolve(response([])));
  try {
    const { unmount } = render(<Notifier enabled />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(global.fetch).not.toHaveBeenCalled();
    unmount();
  } finally {
    delete global.Notification;
  }
});
