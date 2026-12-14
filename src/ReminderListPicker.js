import { useEffect, useState } from 'react';
import { API_URL, apiJson } from './api';
import './ReminderListPicker.css';

// Chooses the reminder list a new reminder goes in (used by Medical's
// "remind me to retest" forms). Lists shared for viewing only are left out.

export default function ReminderListPicker({ value, onChange }) {
  const [lists, setLists] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLists(null);
    setError('');
    apiJson(`${API_URL}/api/reminder-lists`).then((items) => {
      if (active) setLists(items.filter((item) => item.access !== 'view'));
    }).catch((loadError) => {
      if (active) setError(loadError.message);
    });
    return () => { active = false; };
  }, [attempt]);

  if (error) return <p className="reminder-list-picker-error" role="alert">Could not load reminder lists: {error}{' '}
    <button type="button" onClick={() => setAttempt((current) => current + 1)}>Retry</button></p>;
  if (!lists) return <p className="reminder-list-picker-help">Loading reminder lists…</p>;
  if (!lists.length) return <p className="reminder-list-picker-help">Create a reminder list in Reminders before adding a reminder.</p>;
  return <>
    <label>Reminder list<select required value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Choose a list</option>
      {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
    </select></label>
    <p className="reminder-list-picker-help">People with access to the selected list can see this reminder.</p>
  </>;
}
