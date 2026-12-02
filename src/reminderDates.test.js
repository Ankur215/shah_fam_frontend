import {
  applyReminderFilters, dateShortcuts, describeRepeat, dueLabel, groupSmartView, inSmartView, isReminderOverdue,
  localDateString, matchesReminderSearch, reminderDate, snoozeOptions, sortReminders, tagCounts,
} from './reminderDates';

// Wednesday 10 June 2026, 14:00 local time.
const now = new Date(2026, 5, 10, 14, 0);
const item = (overrides) => ({
  id: 1, title: 'Task', due_date: null, due_time: null, is_completed: false, snoozed_until: null,
  priority: 'None', tags: [], ...overrides,
});

test('an all-day reminder is due until the end of its day and stays on its date', () => {
  const allDay = item({ due_date: '2026-06-10' });
  expect(isReminderOverdue(allDay, now)).toBe(false);
  expect(isReminderOverdue(allDay, new Date(2026, 5, 11, 0, 0, 1))).toBe(true);
  // Dates around daylight saving changes keep their calendar day.
  ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01', '2026-12-31'].forEach((day) => {
    expect(localDateString(reminderDate(item({ due_date: day })))).toBe(day);
    expect(localDateString(reminderDate(item({ due_date: day, due_time: '02:30:00' })))).toBe(day);
  });
});

test('a timed reminder is overdue once its time passes; a snooze moves that moment', () => {
  expect(isReminderOverdue(item({ due_date: '2026-06-10', due_time: '13:59:00' }), now)).toBe(true);
  expect(isReminderOverdue(item({ due_date: '2026-06-10', due_time: '14:01:00' }), now)).toBe(false);
  expect(isReminderOverdue(item({ due_date: '2026-06-10', due_time: '09:00:00', snoozed_until: new Date(2026, 5, 10, 15).toISOString() }), now)).toBe(false);
  expect(isReminderOverdue(item({ due_date: '2026-06-01', is_completed: true }), now)).toBe(false);
  expect(isReminderOverdue(item(), now)).toBe(false);
});

test('labels due dates relative to today', () => {
  expect(dueLabel(item({ due_date: '2026-06-10', due_time: '18:30:00' }), now)).toBe('Today · 18:30');
  expect(dueLabel(item({ due_date: '2026-06-11' }), now)).toBe('Tomorrow');
  expect(dueLabel(item({ due_date: '2026-06-09' }), now)).toBe('Yesterday');
  expect(dueLabel(item(), now)).toBe('');
});

test('quick dates: today, tomorrow, this weekend, next week', () => {
  expect(dateShortcuts(now).map((shortcut) => shortcut.value)).toEqual(['2026-06-10', '2026-06-11', '2026-06-13', '2026-06-15']);
  // On a Sunday, "this weekend" is today.
  expect(dateShortcuts(new Date(2026, 5, 14, 9))[2].value).toBe('2026-06-14');
});

test('snooze choices skip "tonight" once it is evening', () => {
  expect(snoozeOptions(now, '08:30').map((option) => option.label))
    .toEqual(['Snooze 15 minutes', 'Snooze 1 hour', 'Snooze until tonight', 'Snooze until tomorrow 08:30']);
  const late = snoozeOptions(new Date(2026, 5, 10, 19, 30));
  expect(late.map((option) => option.label)).not.toContain('Snooze until tonight');
  expect(late.at(-1).until).toEqual(new Date(2026, 5, 11, 9, 0));
});

test('describes repeat rules', () => {
  expect(describeRepeat({ recurrence: 'daily' })).toBe('Repeats daily');
  expect(describeRepeat({ recurrence: 'weekdays' })).toBe('Repeats on weekdays');
  expect(describeRepeat({ recurrence: 'weekly', recurrence_interval: 2, recurrence_days: [1, 3] })).toBe('Repeats every 2 weeks on Tue, Thu');
  expect(describeRepeat({ recurrence: 'yearly', recurrence_end: '2030-01-01' })).toMatch(/^Repeats yearly until /);
  expect(describeRepeat({ recurrence: null })).toBe('');
});

test('smart lists: Today includes overdue, Scheduled groups by day, Flagged and Completed', () => {
  const items = [
    item({ id: 1, title: 'Late', due_date: '2026-06-08' }),
    item({ id: 2, title: 'Now', due_date: '2026-06-10', due_time: '16:00:00' }),
    item({ id: 3, title: 'Later', due_date: '2026-06-12', is_flagged: true }),
    item({ id: 4, title: 'Undated' }),
    item({ id: 5, title: 'Done', due_date: '2026-06-10', is_completed: true, completed_at: '2026-06-10T10:00:00Z' }),
  ];
  const titles = (key) => items.filter((entry) => inSmartView(key, entry, now)).map((entry) => entry.title);
  expect(titles('today')).toEqual(['Late', 'Now']);
  expect(titles('scheduled')).toEqual(['Late', 'Now', 'Later']);
  expect(titles('all')).toEqual(['Late', 'Now', 'Later', 'Undated']);
  expect(titles('flagged')).toEqual(['Later']);
  expect(titles('overdue')).toEqual(['Late']);
  expect(titles('completed')).toEqual(['Done']);
  const scheduled = groupSmartView('scheduled', items.filter((entry) => inSmartView('scheduled', entry, now)), { now });
  expect(scheduled.map((section) => [section.title, section.items.map((entry) => entry.title)]))
    .toEqual([['Overdue', ['Late']], ['Today', ['Now']], [expect.stringMatching(/12/), ['Later']]]);
});

test('All groups by list in list order', () => {
  const lists = [{ id: 10, name: 'Reminders', is_default: true }, { id: 11, name: 'Shop' }];
  const sections = groupSmartView('all', [item({ id: 1, list_id: 11 }), item({ id: 2, list_id: null })], { now, lists });
  expect(sections.map((section) => section.title)).toEqual(['Reminders', 'Shop']);
});

test('sorts, filters, and searches reminders', () => {
  const items = [
    item({ id: 1, title: 'B', priority: 'Low', due_date: '2026-06-12', tags: ['Work'], created_at: '2026-06-01' }),
    item({ id: 2, title: 'A', priority: 'High', due_date: '2026-06-11', created_at: '2026-06-03', description: 'call the bank' }),
    item({ id: 3, title: 'C', priority: 'Medium', created_at: '2026-06-02', subtasks: [{ id: 's', title: 'Passport', done: false }] }),
  ];
  expect(sortReminders(items, 'due').map((entry) => entry.title)).toEqual(['A', 'B', 'C']);
  expect(sortReminders(items, 'priority').map((entry) => entry.title)).toEqual(['A', 'C', 'B']);
  expect(sortReminders(items, 'created').map((entry) => entry.title)).toEqual(['A', 'C', 'B']);
  expect(applyReminderFilters(items, { tag: 'work' }).map((entry) => entry.title)).toEqual(['B']);
  expect(applyReminderFilters(items, { priority: 'High' }).map((entry) => entry.title)).toEqual(['A']);
  expect(items.filter((entry) => matchesReminderSearch(entry, 'bank')).map((entry) => entry.title)).toEqual(['A']);
  expect(items.filter((entry) => matchesReminderSearch(entry, '#work')).map((entry) => entry.title)).toEqual(['B']);
  expect(items.filter((entry) => matchesReminderSearch(entry, 'passport')).map((entry) => entry.title)).toEqual(['C']);
  expect(tagCounts([...items, item({ tags: ['work', 'home'] })])).toEqual([{ tag: 'Work', count: 2 }, { tag: 'home', count: 1 }]);
});
