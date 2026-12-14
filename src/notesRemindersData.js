import { useCallback, useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';

export const NOTES_ENDPOINT = `${API_URL}/api/notes`;
export const REMINDERS_ENDPOINT = `${API_URL}/api/reminders`;
export const REMINDER_LISTS_ENDPOINT = `${API_URL}/api/reminder-lists`;
export const HABITS_ENDPOINT = `${API_URL}/api/habits`;
export const HABIT_VACATIONS_ENDPOINT = `${API_URL}/api/habit-vacations`;

// `enabled`: false while the Notes and Reminders tabs are switched off
// (plannerTabs.js); then nothing is loaded.
export default function useNotesRemindersData(enabled = true) {
  const [notes, setNotes] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [reminderLists, setReminderLists] = useState([]);
  const [trashReminderLists, setTrashReminderLists] = useState([]);
  const [trashNotes, setTrashNotes] = useState([]);
  const [trashReminders, setTrashReminders] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const loadData = useCallback(async () => {
    const [nextNotes, nextReminders, nextTrashNotes, nextTrashReminders, nextLists, nextTrashLists] = await Promise.all([
      apiJson(NOTES_ENDPOINT),
      apiJson(REMINDERS_ENDPOINT),
      apiJson(`${NOTES_ENDPOINT}?trash=true`),
      apiJson(`${REMINDERS_ENDPOINT}?trash=true`),
      apiJson(REMINDER_LISTS_ENDPOINT),
      apiJson(`${REMINDER_LISTS_ENDPOINT}?trash=true`),
    ]);
    setNotes(nextNotes);
    setReminders(nextReminders);
    setTrashNotes(nextTrashNotes);
    setTrashReminders(nextTrashReminders);
    setReminderLists(nextLists);
    setTrashReminderLists(nextTrashLists);
  }, []);

  const loadNotes = useCallback(async () => {
    try {
      const nextNotes = await apiJson(NOTES_ENDPOINT);
      setNotes(nextNotes);
    } catch (err) {
      setLoadError(`Note saved, but the list could not be refreshed: ${err.message}`);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    loadData().then(() => {
      if (active) setHasLoaded(true);
    }).catch((err) => {
      if (active) setLoadError(`Could not load notes and reminders: ${err.message}`);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [enabled, loadData]);

  async function retryLoading() {
    setRefreshing(true);
    try {
      await loadData();
      setHasLoaded(true);
      setLoadError('');
    } catch (err) {
      setLoadError(`Could not refresh notes and reminders: ${err.message}`);
    } finally {
      setRefreshing(false);
    }
  }

  async function refreshAfterChange() {
    try {
      await loadData();
      setLoadError('');
    } catch (err) {
      setLoadError(`Change saved, but the lists could not be refreshed: ${err.message}`);
    }
  }

  return {
    notes,
    reminders,
    reminderLists,
    trashReminderLists,
    trashNotes,
    trashReminders,
    loading,
    hasLoaded,
    refreshing,
    loadError,
    loadNotes,
    retryLoading,
    refreshAfterChange,
  };
}
