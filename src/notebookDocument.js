// The notebook's rich-text schema: the note schema (noteDocument.js) plus
// reminder sections. A notebook is always stored as its full document, since
// Markdown cannot hold reminder sections.
import { getSchema } from '@tiptap/core';
import { NOTE_EXTENSIONS, RICH_DOCUMENT_PREFIX, RICH_MARKDOWN_PREFIX, noteListText, richDocument } from './noteDocument';
import { NOTE_REMINDERS_NODE, NoteReminderBlock, newBlockId } from './NotebookReminderBlock';
import { noteExportText } from './noteActions';
import { isReminderOverdue, reminderDate } from './reminderDates';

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

// Ways to start a notebook: sections by name, `reminders: true` for a
// reminders section. The first is what "+ Notebook" makes.
export const NOTEBOOK_TEMPLATES = [
  { key: 'basic', label: 'Notes and reminders', title: 'New notebook',
    sections: [{ title: 'Notes' }, { title: 'Reminders', reminders: true }] },
  { key: 'person', label: 'Person', title: 'New person',
    sections: [{ title: 'About' }, { title: 'Health' }, { title: 'Contacts' }, { title: 'To do', reminders: true }] },
  { key: 'trip', label: 'Trip', title: 'New trip',
    sections: [{ title: 'Plan' }, { title: 'Packing' }, { title: 'To do', reminders: true }] },
  { key: 'project', label: 'Project', title: 'New project',
    sections: [{ title: 'Goal' }, { title: 'Notes' }, { title: 'Next steps', reminders: true }] },
];

// The stored text of a new notebook with these sections, each with an empty
// line to write in (reminder sections get a new block id).
export function newNotebookContent(sections) {
  const content = sections.flatMap(({ title, reminders }) => [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: title }] },
    ...(reminders ? [{ type: NOTE_REMINDERS_NODE, attrs: { blockId: newBlockId() } }] : []),
    { type: 'paragraph' },
  ]);
  const markdown = sections.map(({ title }) => `## ${title}`).join('\n\n');
  return RICH_DOCUMENT_PREFIX + JSON.stringify({ document: { type: 'doc', content }, markdown });
}

// The reminder sections of a notebook's stored text, in order: [{ blockId, label }],
// each named after the heading above it ("Reminders", "To do"…). Several with
// the same name are numbered so they can be told apart.
export function notebookReminderSections(stored = '') {
  const rich = richDocument(stored);
  if (!rich) return [];
  const sections = [];
  let heading = '';
  (function visit(node) {
    if (node.type === 'heading') heading = (node.content || []).map((part) => part.text || '').join('').trim();
    if (node.type === NOTE_REMINDERS_NODE && node.attrs?.blockId) {
      sections.push({ blockId: node.attrs.blockId, label: heading || 'Reminders' });
    }
    node.content?.forEach(visit);
  }(rich.document));
  return sections.map((section) => {
    const same = sections.filter((other) => other.label === section.label);
    return same.length > 1 ? { ...section, label: `${section.label} (${same.indexOf(section) + 1})` } : section;
  });
}

// How a notebook's reminders stand, for its row in the list: { open, overdue }.
export function reminderStatus(reminders, now) {
  const open = reminders.filter((item) => !item.is_completed);
  return { open: open.length, overdue: open.filter((item) => isReminderOverdue(item, now)).length };
}

// The ways to order the notebook list; starred notebooks always come first.
export const NOTEBOOK_SORTS = [['recent', 'Recently edited'], ['title', 'Title A–Z'], ['reminders', 'Most open reminders']];
const NOTEBOOK_ORDER = {
  recent: (a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')),
  title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
};

// `openCount(notebook)` gives its open reminders, for "Most open reminders";
// ties keep the most recently edited first.
export function sortNotebooks(notebooks, sort, openCount) {
  const order = sort === 'reminders' ? (a, b) => openCount(b) - openCount(a) : NOTEBOOK_ORDER[sort] || NOTEBOOK_ORDER.recent;
  return [...notebooks].sort((a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned))
    || order(a, b) || NOTEBOOK_ORDER.recent(a, b));
}

// One line of plain text, for the list and for search.
export function notebookText(stored) {
  return noteListText(stored || '');
}

// Whether a reminder belongs in the Reminders tab's Today view at `now`: open and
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
