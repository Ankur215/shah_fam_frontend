// Reminder alerts while the app is open in a browser tab.
//
// There is no server push or service worker, so alerts only appear while a tab
// with the app is open (in the foreground or background). Closed tabs get
// nothing; the next time the app opens, an optional summary lists what was
// missed. Settings are kept per browser, like the notification permission.
import { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL, apiJson } from './api';
import { parseLocalDate, reminderDate } from './reminderDates';
import { localDateString } from './dates';
import { isDoneOn, isHabitDue, vacationOn } from './habits';
import { plannerTabOn } from './plannerTabs';

const REMINDERS_ENDPOINT = `${API_URL}/api/reminders`;
const NOTEBOOK_REMINDERS_ENDPOINT = `${API_URL}/api/notebook-reminders`;
const HABITS_ENDPOINT = `${API_URL}/api/habits`;
const VACATIONS_ENDPOINT = `${API_URL}/api/habit-vacations`;
const CHECK_INTERVAL_MS = 30000;

// Reminders in notebooks notify, and so do reminders in lists while the Reminders
// tab is on (plannerTabs.js). Notebook reminders are numbered on their own, so
// their ids get a prefix to keep their alerts apart.
async function loadAlertingReminders() {
  const [inLists, inNotebooks] = await Promise.all([
    plannerTabOn('Reminders') ? apiJson(REMINDERS_ENDPOINT) : [],
    apiJson(NOTEBOOK_REMINDERS_ENDPOINT),
  ]);
  if (!Array.isArray(inLists) || !Array.isArray(inNotebooks)) return null;
  return [...inLists, ...inNotebooks.map((reminder) => ({ ...reminder, id: `notebook-${reminder.id}` }))];
}
const REFRESH_INTERVAL_MS = 60000;
// Only reminders that came due this recently notify, so opening the app does not
// replay every old overdue reminder one by one.
const NOTIFY_WINDOW_MS = 5 * 60000;
const SETTINGS_KEY = 'shahFamily.reminders.notificationSettings';
const NOTIFIED_KEY = 'shahFamily.reminders.notified';
const SUMMARY_KEY = 'shahFamily.reminders.lastMissedSummary';
const KEEP_NOTIFIED_MS = 3 * 86400000;

// The Daily Planner tab a loaded reminder is in (notebook ids are prefixed above).
function reminderTab(reminder) {
  return String(reminder.id).startsWith('notebook-') ? 'Notebook' : 'Reminders';
}

export const DEFAULT_NOTIFICATION_SETTINGS = {
  enabled: true,
  // All-day reminders (a date without a time) alert at this time on their day.
  allDayTime: '09:00',
  // Ask the browser not to play a sound. The sound itself is chosen by the system.
  silent: false,
  // When the app opens, one notice lists reminders that came due while it was closed.
  missedSummary: true,
  // Show alerts inside the app when browser notifications are blocked or
  // unsupported. Off by default: it polls the server while the app is open.
  inApp: false,
};

function readStorage(key, fallback) {
  try {
    const stored = window.localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: settings last until the page reloads.
  }
}

export function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function readNotificationSettings() {
  const stored = readStorage(SETTINGS_KEY, {});
  const settings = { ...DEFAULT_NOTIFICATION_SETTINGS };
  if (stored && typeof stored === 'object') {
    ['enabled', 'silent', 'missedSummary', 'inApp'].forEach((key) => {
      if (typeof stored[key] === 'boolean') settings[key] = stored[key];
    });
    if (isValidTime(stored.allDayTime)) settings.allDayTime = stored.allDayTime;
  }
  return settings;
}

export function saveNotificationSettings(settings) {
  writeStorage(SETTINGS_KEY, settings);
}

export function notificationPermission() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

// The browser's notification permission and a function that asks for it.
// Shared by Reminders, Habits, and the notification settings dialog.
export function useNotificationPermission() {
  const [permission, setPermission] = useState(notificationPermission);
  const request = useCallback(async () => {
    if (typeof Notification === 'undefined') return 'unsupported';
    const result = await Notification.requestPermission();
    setPermission(result);
    return result;
  }, []);
  return [permission, request, setPermission];
}

// The moment a reminder should alert: its snooze end, its due time, or for an
// all-day reminder the configured time on its day. Null when it never alerts.
export function alertMoment(reminder, settings = DEFAULT_NOTIFICATION_SETTINGS) {
  if (reminder.is_completed) return null;
  if (reminder.snoozed_until || reminder.due_time) return reminderDate(reminder);
  if (!reminder.due_date || !isValidTime(settings.allDayTime)) return null;
  const [hours, minutes] = settings.allDayTime.split(':').map(Number);
  const moment = parseLocalDate(reminder.due_date);
  moment.setHours(hours, minutes, 0, 0);
  return moment;
}

// Reminders that should notify at `now`: not completed, due within the last few
// minutes, and not notified before. Keys include the due moment, so a snoozed
// reminder notifies again when the snooze ends.
export function remindersToNotify(reminders, now, notifiedKeys, settings = DEFAULT_NOTIFICATION_SETTINGS) {
  return reminders.flatMap((reminder) => {
    const due = alertMoment(reminder, settings);
    if (!due || due > now || now - due > NOTIFY_WINDOW_MS) return [];
    const key = `${reminder.id}-${due.getTime()}`;
    return notifiedKeys.has(key) ? [] : [{ reminder, key }];
  });
}

// Open reminders whose alert time passed while the app was closed (in the last
// day, before the normal notify window).
export function missedReminders(reminders, now, settings = DEFAULT_NOTIFICATION_SETTINGS) {
  return reminders.filter((reminder) => {
    const due = alertMoment(reminder, settings);
    return due && now - due > NOTIFY_WINDOW_MS && now - due < 86400000;
  });
}

// Habits whose reminder time came up in the last few minutes today: due (not
// paused), not done yet, not on a family vacation, and not notified before.
export function habitsToNotify(habits, now, notifiedKeys, vacations = []) {
  const day = localDateString(now);
  if (vacationOn(vacations, day)) return [];
  return habits.flatMap((habit) => {
    if (habit.is_archived || !habit.reminder_time || !isHabitDue(habit, day) || isDoneOn(habit, day)) return [];
    const [hours, minutes] = habit.reminder_time.split(':').map(Number);
    const due = parseLocalDate(day);
    due.setHours(hours, minutes, 0, 0);
    if (due > now || now - due > NOTIFY_WINDOW_MS) return [];
    const key = `habit-${habit.id}-${day}`;
    return notifiedKeys.has(key) ? [] : [{ habit, key }];
  });
}

function loadNotifiedKeys() {
  const stored = readStorage(NOTIFIED_KEY, []);
  const cutoff = Date.now() - KEEP_NOTIFIED_MS;
  return new Map((Array.isArray(stored) ? stored : [])
    .filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && entry[1] > cutoff));
}

// Shows reminder alerts on every page while the app is open. Each tick re-reads
// the settings and permission, so changes take effect without a reload.
// Notified reminders are remembered in this browser, so reloading or having two
// tabs open does not alert twice. `onInAppAlert({ title, body })` is called
// instead of a system notification when those are blocked or unsupported.
// Clicking a system notification calls `onOpen(tab)` with the Daily Planner tab
// it is about: 'Notebook', 'Reminders' or 'Habits'.
export default function useReminderNotifications(enabled, onInAppAlert, onOpen) {
  const inApp = useRef(onInAppAlert);
  inApp.current = onInAppAlert;
  const openTab = useRef(onOpen);
  openTab.current = onOpen;

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let reminders = [];
    let habits = [];
    let vacations = [];
    let lastRefresh = 0;
    let summaryChecked = false;

    function deliver(title, body, tag, settings, tab) {
      if (notificationPermission() === 'granted') {
        const notification = new Notification(title, { body, tag, silent: settings.silent });
        notification.onclick = () => {
          window.focus();
          openTab.current?.(tab);
        };
      } else if (settings.inApp && inApp.current) {
        inApp.current({ title, body });
      }
    }

    async function check() {
      const settings = readNotificationSettings();
      const canAlert = notificationPermission() === 'granted' || (settings.inApp && inApp.current);
      if (!settings.enabled || !canAlert) return;
      if (Date.now() - lastRefresh >= REFRESH_INTERVAL_MS) {
        lastRefresh = Date.now();
        try {
          reminders = await loadAlertingReminders();
        } catch {
          return;
        }
        // Habits share these alerts; if they cannot load, reminders still work.
        [habits, vacations] = await Promise.all([
          apiJson(HABITS_ENDPOINT).catch(() => habits),
          apiJson(VACATIONS_ENDPOINT).catch(() => vacations),
        ]);
      }
      if (cancelled || !Array.isArray(reminders)) return;
      const now = new Date();
      // Re-read each tick so another tab's alerts count as already shown.
      const notified = loadNotifiedKeys();
      const due = remindersToNotify(reminders, now, notified, settings);
      due.forEach(({ reminder, key }) => {
        notified.set(key, now.getTime());
        deliver(reminder.title, reminder.description || 'Reminder due now.', key, settings, reminderTab(reminder));
      });
      if (Array.isArray(habits)) {
        habitsToNotify(habits, now, notified, Array.isArray(vacations) ? vacations : []).forEach(({ habit, key }) => {
          notified.set(key, now.getTime());
          deliver(habit.name, 'Time for your habit.', key, settings, 'Habits');
        });
      }

      if (!summaryChecked) {
        summaryChecked = true;
        const today = localDateString(now);
        const missed = missedReminders(reminders, now, settings)
          .filter((reminder) => !notified.has(`${reminder.id}-${alertMoment(reminder, settings).getTime()}`));
        if (settings.missedSummary && missed.length && readStorage(SUMMARY_KEY, null) !== today) {
          writeStorage(SUMMARY_KEY, today);
          const names = missed.slice(0, 3).map((reminder) => reminder.title).join(', ');
          deliver(
            `${missed.length} ${missed.length === 1 ? 'reminder' : 'reminders'} came due while you were away`,
            missed.length > 3 ? `${names}, and ${missed.length - 3} more` : names,
            `missed-${today}`, settings, reminderTab(missed[0]),
          );
        }
        missed.forEach((reminder) => notified.set(`${reminder.id}-${alertMoment(reminder, settings).getTime()}`, now.getTime()));
      }
      writeStorage(NOTIFIED_KEY, [...notified.entries()]);
    }

    check();
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enabled]);
}
