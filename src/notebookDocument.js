// The notebook's rich-text schema: the note schema (noteDocument.js) plus
// reminder sections. A notebook is always stored as its full document, since
// Markdown cannot hold reminder sections.
import { getSchema } from '@tiptap/core';
import { NOTE_EXTENSIONS, RICH_DOCUMENT_PREFIX, RICH_MARKDOWN_PREFIX, noteListText, richDocument } from './noteDocument';
import { NoteReminderBlock } from './NotebookReminderBlock';
import { noteExportText } from './noteActions';
import { reminderDate } from './reminderDates';

export const NOTEBOOK_EXTENSIONS = [...NOTE_EXTENSIONS, NoteReminderBlock];

const NOTEBOOK_SCHEMA = getSchema(NOTEBOOK_EXTENSIONS);

function validDocument(document) {
  try {
    NOTEBOOK_SCHEMA.nodeFromJSON(document).check();
    return true;
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return false;
    throw error;
  }
}

// What to load into the editor: { content, contentType }, or null when the
// saved text cannot be read. Notebooks saved as Markdown still open.
export function notebookEditorContent(stored = '') {
  const rich = richDocument(stored);
  if (rich === false) return null;
  if (rich) return validDocument(rich.document) ? { content: rich.document, contentType: 'json' } : null;
  if (stored.startsWith(RICH_MARKDOWN_PREFIX)) {
    return { content: stored.slice(RICH_MARKDOWN_PREFIX.length), contentType: 'markdown' };
  }
  // Older text was plain, so "<" is text, not markup.
  return { content: stored.replace(/</g, '&lt;'), contentType: 'markdown' };
}

export function notebookContent(editor) {
  return RICH_DOCUMENT_PREFIX + JSON.stringify({ document: editor.getJSON(), markdown: editor.getMarkdown() });
}

// One line of plain text, for the list and for search.
export function notebookText(stored) {
  return noteListText(stored || '');
}

// Whether a reminder belongs in the Notebook's Today list at `now`: open and
// due (or snoozed until) by the end of today, or completed today.
export function dueToday(reminder, now) {
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const due = reminderDate(reminder);
  if (!due || due >= endOfToday) return false;
  if (!reminder.is_completed) return true;
  const completed = reminder.completed_at ? new Date(reminder.completed_at) : null;
  return Boolean(completed) && completed >= new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// The notebook as plain text, for copying, exporting and sending: its title and
// text, then its reminders ([x] when done, with the due date when set).
export function notebookExportText(notebook, reminders = []) {
  const text = noteExportText(notebook);
  if (!reminders.length) return text;
  const lines = reminders.map((item) =>
    `[${item.is_completed ? 'x' : ' '}] ${item.title}${item.due_date ? ` (due ${item.due_date})` : ''}`);
  return `${text}\nReminders\n${lines.join('\n')}\n`;
}
