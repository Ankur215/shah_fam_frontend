import { useEffect, useRef } from 'react';
import { API_URL, apiJson } from './api';
import { reminderDate } from './ReminderViews';

const REMINDERS_ENDPOINT = `${API_URL}/api/reminders`;
const CHECK_INTERVAL_MS = 30000;
const REFRESH_INTERVAL_MS = 60000;
// Only reminders that came due this recently notify, so opening the app does not
// replay every old overdue reminder.
const NOTIFY_WINDOW_MS = 5 * 60000;

// Reminders that should notify at `now`: not completed, with a due time or a
// snooze (date-only reminders have no moment to notify at), due within the last
// few minutes, and not notified before. Keys include the due moment, so a
// snoozed reminder notifies again when the snooze ends.
export function remindersToNotify(reminders, now, notifiedKeys) {
  return reminders.flatMap((reminder) => {
    if (reminder.is_completed || (!reminder.due_time && !reminder.snoozed_until)) return [];
    const due = reminderDate(reminder);
    if (!due || due > now || now - due > NOTIFY_WINDOW_MS) return [];
    const key = `${reminder.id}-${due.getTime()}`;
    return notifiedKeys.has(key) ? [] : [{ reminder, key }];
  });
}

// Shows a browser notification when a reminder comes due. It runs on every page
// while the app is open, once the browser allows notifications, and checks the
// permission on each tick so allowing them later takes effect without a reload.
export default function useReminderNotifications(enabled) {
  const notifiedKeys = useRef(new Set());

  useEffect(() => {
    if (!enabled || typeof Notification === 'undefined') return undefined;
    let cancelled = false;
    let reminders = [];
    let lastRefresh = 0;

    async function check() {
      if (Notification.permission !== 'granted') return;
      if (Date.now() - lastRefresh >= REFRESH_INTERVAL_MS) {
        lastRefresh = Date.now();
        try {
          reminders = await apiJson(REMINDERS_ENDPOINT);
        } catch {
          return;
        }
      }
      if (cancelled || !Array.isArray(reminders)) return;
      remindersToNotify(reminders, new Date(), notifiedKeys.current).forEach(({ reminder, key }) => {
        notifiedKeys.current.add(key);
        const notification = new Notification(reminder.title, {
          body: reminder.description || 'Reminder due now.',
          tag: key,
        });
        notification.onclick = () => window.focus();
      });
    }

    check();
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enabled]);
}
