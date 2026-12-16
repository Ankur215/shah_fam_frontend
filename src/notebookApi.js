// Server calls for the Notebook tab (app/notebook.py). Notebooks and the
// reminders in them have their own endpoints, apart from notes and reminder lists;
// each reminder names its notebook (notebook_id) and reminders section (block_id).
import { API_URL, apiJson } from './api';
import { isEncrypted } from './noteLock';

const NOTEBOOKS = `${API_URL}/api/notebooks`;
const REMINDERS = `${API_URL}/api/notebook-reminders`;

export async function loadNotebookData() {
  const [notebooks, reminders, trashNotebooks, trashReminders] = await Promise.all([
    apiJson(NOTEBOOKS),
    apiJson(REMINDERS),
    apiJson(`${NOTEBOOKS}?trash=true`),
    apiJson(`${REMINDERS}?trash=true`),
  ]);
  return { notebooks, reminders, trashNotebooks, trashReminders };
}

// The reminders in every notebook this person can see (for the Notebook tab's count).
export function loadNotebookReminders() {
  return apiJson(REMINDERS);
}

// `lock` is { is_locked, lock_hint } for a copy of a locked notebook.
export function createNotebook(title, content = '', lock = {}) {
  return apiJson(NOTEBOOKS, { method: 'POST', body: JSON.stringify({ title, content, ...lock }) });
}

// What a copied reminder keeps: everything but its place, completion and history.
const COPIED_REMINDER_FIELDS = [
  'title', 'description', 'priority', 'is_flagged', 'tags', 'subtasks', 'due_date', 'due_time',
  'recurrence', 'recurrence_interval', 'recurrence_days', 'recurrence_end',
];

// A new notebook with the text of `notebook` and copies of its open reminders,
// each in the same section. A copy of a locked notebook keeps its encrypted
// text, so it opens with the same password. Returns the new notebook.
export async function duplicateNotebook(notebook, title, reminders) {
  const lock = notebook.is_locked || isEncrypted(notebook.content) ? { is_locked: true, lock_hint: notebook.lock_hint || null } : {};
  const created = await createNotebook(title, notebook.content || '', lock);
  const open = reminders.filter((item) => !item.is_completed)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  for (const reminder of open) {
    const fields = Object.fromEntries(COPIED_REMINDER_FIELDS.filter((key) => key in reminder)
      .map((key) => [key, reminder[key]]));
    // One at a time, so the copies keep their order.
    await addNotebookReminder(created.id, reminder.block_id, fields);
  }
  return created;
}

export function saveNotebook(id, changes) {
  return apiJson(`${NOTEBOOKS}/${id}`, { method: 'PUT', body: JSON.stringify(changes) });
}

export function trashNotebook(id, permanent = false) {
  return apiJson(`${NOTEBOOKS}/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
}

export function restoreNotebook(id) {
  return apiJson(`${NOTEBOOKS}/${id}/restore`, { method: 'POST' });
}

export function addNotebookReminder(notebookId, blockId, fields) {
  return apiJson(REMINDERS, {
    method: 'POST', body: JSON.stringify({ ...fields, notebook_id: notebookId, block_id: blockId }),
  });
}

export function updateReminder(id, changes) {
  return apiJson(`${REMINDERS}/${id}`, { method: 'PUT', body: JSON.stringify(changes) });
}

export function skipReminder(id) {
  return apiJson(`${REMINDERS}/${id}/skip`, { method: 'POST' });
}

export function reorderReminders(ids) {
  return apiJson(`${REMINDERS}/order`, { method: 'PUT', body: JSON.stringify({ ids }) });
}

export function trashReminder(id, permanent = false) {
  return apiJson(`${REMINDERS}/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
}

export function restoreReminder(id) {
  return apiJson(`${REMINDERS}/${id}/restore`, { method: 'POST' });
}
