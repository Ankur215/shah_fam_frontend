// Plain helpers for the Notes view: sorting, list dates, plain-text export,
// templates, tags, and whole-note checklist edits. Nothing here touches React.
import { TextSelection } from '@tiptap/pm/state';
import { notePreview } from './noteDocument';

export const NOTE_SORTS = [
  ['edited', 'Date edited'],
  ['created', 'Date created'],
  ['title', 'Title'],
];

function time(value) {
  const parsed = Date.parse(value || '');
  return Number.isNaN(parsed) ? 0 : parsed;
}

// Starred notes come first (like a "Starred" shelf), then the chosen order.
export function sortNotes(notes, sort = 'edited', starredFirst = true) {
  const compare = sort === 'title'
    ? (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true })
    : (a, b) => time(sort === 'created' ? b.created_at : b.updated_at) - time(sort === 'created' ? a.created_at : a.updated_at);
  return [...notes].sort((a, b) => (starredFirst ? Number(b.is_pinned) - Number(a.is_pinned) : 0) || compare(a, b));
}

// Short date for the note list: a time today, "Yesterday", a weekday this week, else the date.
export function formatNoteDate(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((startOfToday - new Date(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);
  if (days === 0) return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  return date.toLocaleDateString();
}

export function formatNoteTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, {
    dateStyle: 'medium', timeStyle: 'short',
  });
}

export function textStats(text) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const characters = text.replace(/\n/g, '').length;
  return { words, characters };
}

// "#Work, ideas ,, #work" -> ["Work", "ideas"]: no "#", no blanks, no repeats.
export function parseTags(value) {
  const seen = new Set();
  return value.split(',').map((tag) => tag.trim().replace(/^#+/, '').trim()).filter((tag) => {
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const ENTITIES = { '&nbsp;': ' ', '&#160;': ' ', '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'" };

// Readable plain text for copying or exporting: list markers and checkboxes are
// kept as text, formatting markers are removed, and links show their address.
export function notePlainText(content = '') {
  return notePreview(content)
    .split('\n')
    .map((line) => line
      .replace(/^(\s*)#{1,6}\s+/, '$1')
      .replace(/^(\s*)[-*+]\s+\[([ xX])\]\s?/, (_, indent, mark) => `${indent}[${mark.trim() ? 'x' : ' '}] `)
      .replace(/^(\s*)[-*+]\s+/, '$1• ')
      .replace(/!?\[([^\]]*)\]\(([^)\s]+)\)/g, (_, label, url) => (label && label !== url ? `${label} (${url})` : url))
      .replace(/\*\*|__|~~|`/g, '')
      .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1$2')
      .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1')
      .replace(/&(nbsp|#160|lt|gt|amp|quot|#39);/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? entity)
      .replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function noteExportText(note) {
  const body = notePlainText(note.content);
  return body ? `${note.title}\n\n${body}\n` : `${note.title}\n`;
}

export function exportFileName(title) {
  const printable = [...String(title || '')].filter((character) => character >= ' ').join('');
  const safe = printable.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${safe || 'Note'}.txt`;
}

export function duplicateTitle(title, existingTitles = []) {
  const taken = new Set(existingTitles.map((name) => name.toLowerCase()));
  const base = `${title} copy`.slice(0, 250);
  if (!taken.has(base.toLowerCase())) return base;
  for (let count = 2; ; count += 1) {
    const candidate = `${base} ${count}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

function longDate(now) {
  return now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

// Starting points for common notes. Content is Markdown, which the editor reads
// directly; the placeholder words are there to be typed over.
export const NOTE_TEMPLATES = [
  {
    key: 'meeting',
    label: 'Meeting notes',
    title: (now) => `Meeting notes – ${now.toLocaleDateString()}`,
    content: '## Attendees\n\n- Name\n\n## Agenda\n\n1. Topic\n\n## Notes\n\nDiscussion\n\n## Action items\n\n- [ ] Task',
  },
  {
    key: 'journal',
    label: 'Daily journal',
    title: (now) => `Journal – ${longDate(now)}`,
    content: '## Grateful for\n\n- Something good\n\n## Today\'s focus\n\n- [ ] One thing\n\n## Reflections\n\nHow the day went',
  },
  {
    key: 'tasks',
    label: 'Task list',
    title: () => 'To-do list',
    content: '- [ ] First task\n- [ ] Second task\n- [ ] Third task',
  },
];

function mapNodes(node, transform) {
  const content = node.content?.map((child) => mapNodes(child, transform));
  return transform(content ? { ...node, content } : node);
}

export function hasChecklist(node) {
  return node?.type === 'taskList' || Boolean(node?.content?.some(hasChecklist));
}

// Turns every checklist into a bulleted list, keeping the text and nesting.
export function checklistToBullets(document) {
  return mapNodes(document, (node) => {
    if (node.type === 'taskList') return { ...node, type: 'bulletList', attrs: undefined };
    if (node.type === 'taskItem') return { ...node, type: 'listItem', attrs: undefined };
    return node;
  });
}

// Moves checked items below unchecked ones in each checklist, keeping their order.
export function moveCheckedToBottom(document) {
  return mapNodes(document, (node) => {
    if (node.type !== 'taskList' || !node.content) return node;
    const open = node.content.filter((item) => !item.attrs?.checked);
    const done = node.content.filter((item) => item.attrs?.checked);
    return { ...node, content: [...open, ...done] };
  });
}

function stripUndefined(value) {
  return JSON.parse(JSON.stringify(value));
}

// Replaces the editor's document with `transform(document)` as one undoable step,
// keeping the cursor where it was (or as close as the new document allows).
export function transformNoteDocument(editor, transform) {
  const next = stripUndefined(transform(editor.getJSON()));
  if (JSON.stringify(next) === JSON.stringify(editor.getJSON())) return false;
  return editor.chain().focus().command(({ tr, state }) => {
    const { from, to } = state.selection;
    const node = state.schema.nodeFromJSON(next);
    tr.replaceWith(0, state.doc.content.size, node.content);
    const size = tr.doc.content.size;
    tr.setSelection(TextSelection.between(tr.doc.resolve(Math.min(from, size)), tr.doc.resolve(Math.min(to, size))));
    return true;
  }).run();
}
