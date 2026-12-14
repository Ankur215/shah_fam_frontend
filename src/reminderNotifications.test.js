import { render, waitFor } from '@testing-library/react';
import useReminderNotifications, {
  DEFAULT_NOTIFICATION_SETTINGS, alertMoment, habitsToNotify, missedReminders, readNotificationSettings, remindersToNotify,
} from './reminderNotifications';
import { localDateString } from './dates';

function response(data) {
  return { ok: true, status: 200, text: async () => JSON.stringify(data) };
}

// Reminders in lists (/api/reminders), none in notebooks (/api/notebook-reminders).
function inListsOnly(reminders, inNotebooks = []) {
  return jest.fn((url) => Promise.resolve(response(url === '/api/notebook-reminders' ? inNotebooks : reminders)));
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
  global.fetch = inListsOnly([
    reminder({ due_date: localDateString(dueNow), due_time: dueTime, description: 'Ask about Sunday' }),
  ]);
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

describe('settings and all-day reminders', () => {
  afterEach(() => window.localStorage.clear());

  test('all-day reminders alert at the configured time on their day', () => {
    const allDay = reminder({ due_time: null });
    const at9 = new Date(2026, 4, 10, 9, 1);
    expect(remindersToNotify([allDay], at9, new Set())).toHaveLength(1);
    expect(remindersToNotify([allDay], at9, new Set(), { ...DEFAULT_NOTIFICATION_SETTINGS, allDayTime: '10:00' })).toEqual([]);
    expect(alertMoment(allDay, { ...DEFAULT_NOTIFICATION_SETTINGS, allDayTime: '07:30' })).toEqual(new Date(2026, 4, 10, 7, 30));
  });

  test('finds reminders missed while the app was closed (within a day)', () => {
    const items = [
      reminder({ id: 1, due_time: at(8, 0) }),
      reminder({ id: 2, due_time: at(9, 58) }),
      reminder({ id: 3, due_date: '2026-05-08' }),
      reminder({ id: 4, due_time: at(7, 0), is_completed: true }),
    ];
    expect(missedReminders(items, now).map((item) => item.id)).toEqual([1]);
  });

  test('reads stored settings and ignores invalid values', () => {
    window.localStorage.setItem('shahFamily.reminders.notificationSettings',
      JSON.stringify({ allDayTime: '25:00', silent: true, enabled: 'yes' }));
    expect(readNotificationSettings()).toEqual({ ...DEFAULT_NOTIFICATION_SETTINGS, silent: true });
  });

  test('shows due reminders in the app when browser notifications are blocked and in-app alerts are on', async () => {
    window.localStorage.setItem('shahFamily.reminders.notificationSettings', JSON.stringify({ inApp: true, missedSummary: false }));
    global.Notification = jest.fn();
    global.Notification.permission = 'denied';
    const dueNow = new Date(Date.now() - 30000);
    const dueTime = `${String(dueNow.getHours()).padStart(2, '0')}:${String(dueNow.getMinutes()).padStart(2, '0')}:00`;
    global.fetch = inListsOnly([
      reminder({ id: 9, due_date: localDateString(dueNow), due_time: dueTime }),
    ]);
    const alerts = [];
    function InAppNotifier() {
      useReminderNotifications(true, (alert) => alerts.push(alert));
      return null;
    }
    try {
      const { unmount } = render(<InAppNotifier />);
      await waitFor(() => expect(alerts).toEqual([{ title: 'Call home', body: 'Reminder due now.' }]));
      expect(global.Notification).not.toHaveBeenCalled();
      unmount();
      // Remembered in this browser: a reload (or a second tab) does not alert again.
      const { unmount: unmountAgain } = render(<InAppNotifier />);
      await waitFor(() => expect(global.fetch.mock.calls.filter(([url]) => url === '/api/reminders')).toHaveLength(2));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(alerts).toHaveLength(1);
      unmountAgain();
    } finally {
      delete global.Notification;
    }
  });

  test('passes the silent setting to browser notifications and respects turning alerts off', async () => {
    const shown = [];
    global.Notification = jest.fn(function Notification(title, options) { shown.push({ title, ...options }); });
    global.Notification.permission = 'granted';
    const dueNow = new Date(Date.now() - 30000);
    const dueTime = `${String(dueNow.getHours()).padStart(2, '0')}:${String(dueNow.getMinutes()).padStart(2, '0')}:00`;
    global.fetch = inListsOnly([reminder({ id: 7, due_date: localDateString(dueNow), due_time: dueTime })]);
    try {
      window.localStorage.setItem('shahFamily.reminders.notificationSettings', JSON.stringify({ enabled: false }));
      const { unmount: unmountOff } = render(<Notifier enabled />);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(global.fetch).not.toHaveBeenCalled();
      unmountOff();
      window.localStorage.setItem('shahFamily.reminders.notificationSettings', JSON.stringify({ silent: true }));
      const { unmount: unmountOn } = render(<Notifier enabled />);
      await waitFor(() => expect(shown).toEqual([expect.objectContaining({ title: 'Call home', silent: true })]));
      unmountOn();
    } finally {
      delete global.Notification;
    }
  });
});

describe('habit reminders', () => {
  const at10 = new Date(2026, 4, 10, 10, 2);
  const habit = (overrides) => ({
    id: 3, name: 'Stretch', reminder_time: '10:00', start_date: '2026-05-01', schedule_type: 'daily',
    schedule_days: [], completed_dates: [], is_archived: false, ...overrides,
  });

  test('a due habit notifies once, shortly after its reminder time', () => {
    const notified = new Set();
    const due = habitsToNotify([habit()], at10, notified);
    expect(due.map(({ habit: item }) => item.name)).toEqual(['Stretch']);
    notified.add(due[0].key);
    expect(habitsToNotify([habit()], at10, notified)).toEqual([]);
    expect(habitsToNotify([habit()], new Date(2026, 4, 10, 9, 59), new Set())).toEqual([]);
    expect(habitsToNotify([habit()], new Date(2026, 4, 10, 10, 30), new Set())).toEqual([]);
  });

  test('skips habits that are done, paused, not scheduled, archived, or on vacation', () => {
    const skipped = [
      habit({ id: 1, completed_dates: ['2026-05-10'] }),
      habit({ id: 2, pauses: [{ from: '2026-05-09', until: null }] }),
      habit({ id: 3, schedule_type: 'weekly', schedule_days: [0] }), // 2026-05-10 is a Sunday
      habit({ id: 4, is_archived: true }),
      habit({ id: 5, reminder_time: null }),
    ];
    expect(habitsToNotify(skipped, at10, new Set())).toEqual([]);
    expect(habitsToNotify([habit()], at10, new Set(), [{ start_date: '2026-05-10', end_date: '2026-05-12' }])).toEqual([]);
  });

  test('the app-wide notifier sends habit reminders on any page', async () => {
    const shown = [];
    global.Notification = jest.fn(function Notification(title, options) { shown.push({ title, ...options }); });
    global.Notification.permission = 'granted';
    const now = new Date(Date.now() - 30000);
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    global.fetch = jest.fn((url) => Promise.resolve(response(url === '/api/habits'
      ? [habit({ id: 8, name: 'Walk', reminder_time: time, start_date: localDateString(new Date(Date.now() - 86400000 * 3)) })]
      : [])));
    try {
      const { unmount } = render(<Notifier enabled />);
      await waitFor(() => expect(shown).toEqual([expect.objectContaining({ title: 'Walk', body: 'Time for your habit.' })]));
      unmount();
    } finally {
      delete global.Notification;
      window.localStorage.clear();
    }
  });
});

test('reminders in notebooks alert too, kept apart from list reminders with the same id', async () => {
  window.localStorage.setItem('shahFamily.reminders.notificationSettings', JSON.stringify({ inApp: true, missedSummary: false }));
  global.Notification = jest.fn();
  global.Notification.permission = 'denied';
  const dueNow = new Date(Date.now() - 30000);
  const dueTime = `${String(dueNow.getHours()).padStart(2, '0')}:${String(dueNow.getMinutes()).padStart(2, '0')}:00`;
  global.fetch = inListsOnly(
    [reminder({ id: 9, due_date: localDateString(dueNow), due_time: dueTime })],
    [reminder({ id: 9, title: 'Refill tablets', notebook_id: 1, block_id: 'b1', due_date: localDateString(dueNow), due_time: dueTime })],
  );
  const alerts = [];
  function InAppNotifier() {
    useReminderNotifications(true, (alert) => alerts.push(alert));
    return null;
  }
  try {
    const { unmount } = render(<InAppNotifier />);
    await waitFor(() => expect(alerts.map((alert) => alert.title).sort()).toEqual(['Call home', 'Refill tablets']));
    unmount();
  } finally {
    delete global.Notification;
  }
});

test('clicking a notification opens the tab its reminder is in', async () => {
  window.localStorage.setItem('shahFamily.reminders.notificationSettings', JSON.stringify({ missedSummary: false }));
  const shown = [];
  global.Notification = jest.fn(function Notification(title) { shown.push({ title, notification: this }); });
  global.Notification.permission = 'granted';
  const dueNow = new Date(Date.now() - 30000);
  const dueTime = `${String(dueNow.getHours()).padStart(2, '0')}:${String(dueNow.getMinutes()).padStart(2, '0')}:00`;
  global.fetch = inListsOnly(
    [reminder({ id: 3, title: 'Call home', due_date: localDateString(dueNow), due_time: dueTime })],
    [reminder({ id: 4, title: 'Refill tablets', notebook_id: 1, block_id: 'b1', due_date: localDateString(dueNow), due_time: dueTime })],
  );
  const opened = [];
  function OpeningNotifier() {
    useReminderNotifications(true, undefined, (tab) => opened.push(tab));
    return null;
  }
  const focus = jest.spyOn(window, 'focus').mockImplementation(() => {});
  try {
    const { unmount } = render(<OpeningNotifier />);
    await waitFor(() => expect(shown).toHaveLength(2));
    shown.find((item) => item.title === 'Refill tablets').notification.onclick();
    shown.find((item) => item.title === 'Call home').notification.onclick();
    expect(opened).toEqual(['Notebook', 'Reminders']);
    expect(focus).toHaveBeenCalledTimes(2);
    unmount();
  } finally {
    delete global.Notification;
    window.localStorage.removeItem('shahFamily.reminders.notificationSettings');
  }
});
