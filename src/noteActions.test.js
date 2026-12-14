import { Editor } from '@tiptap/core';
import {
  checklistToBullets, duplicateTitle, exportFileName, formatNoteDate, hasChecklist, moveCheckedToBottom,
  noteExportText, notePlainText, parseTags, sortNotes, textStats, transformNoteDocument,
} from './noteActions';
import { NOTE_EXTENSIONS, RICH_DOCUMENT_PREFIX } from './noteDocument';

const notes = [
  { id: 1, title: 'banana', is_pinned: false, created_at: '2026-01-03T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 2, title: 'Apple', is_pinned: true, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' },
  { id: 3, title: 'cherry 10', is_pinned: false, created_at: '2026-01-02T00:00:00Z', updated_at: '2026-01-05T00:00:00Z' },
  { id: 4, title: 'cherry 9', is_pinned: false, created_at: '2026-01-04T00:00:00Z', updated_at: '2026-01-04T00:00:00Z' },
];

test('sorts notes with starred notes first', () => {
  expect(sortNotes(notes, 'edited').map((note) => note.id)).toEqual([2, 3, 4, 1]);
  expect(sortNotes(notes, 'created').map((note) => note.id)).toEqual([2, 4, 1, 3]);
  expect(sortNotes(notes, 'title').map((note) => note.id)).toEqual([2, 1, 4, 3]);
  expect(sortNotes(notes, 'title', false).map((note) => note.id)).toEqual([2, 1, 4, 3]);
  expect(sortNotes(notes, 'edited', false).map((note) => note.id)).toEqual([3, 4, 2, 1]);
});

test('formats list dates relative to today', () => {
  const now = new Date(2026, 11, 10, 15, 0);
  expect(formatNoteDate(new Date(2026, 11, 10, 9, 5).toISOString(), now)).toMatch(/9:05/);
  expect(formatNoteDate(new Date(2026, 11, 9, 23, 0).toISOString(), now)).toBe('Yesterday');
  expect(formatNoteDate(new Date(2026, 11, 6, 12, 0).toISOString(), now))
    .toBe(new Date(2026, 11, 6).toLocaleDateString(undefined, { weekday: 'long' }));
  expect(formatNoteDate(new Date(2026, 10, 1).toISOString(), now)).toBe(new Date(2026, 10, 1).toLocaleDateString());
  expect(formatNoteDate('not a date', now)).toBe('');
});

test('reads tags with or without # and drops blanks and repeats', () => {
  expect(parseTags('#work, ideas ,, #Work, ##home ,#')).toEqual(['work', 'ideas', 'home']);
});

test('counts words and characters', () => {
  expect(textStats('')).toEqual({ words: 0, characters: 0 });
  expect(textStats('  Two words\nand more ')).toEqual({ words: 4, characters: 20 });
});

test('turns a note into readable plain text', () => {
  const content = '# Trip\n\nPack **light** and *early*\n\n- [ ] Passport\n- [x] Tickets\n- Shoes\n  - Boots\n1. First\n'
    + 'See [the map](https://example.com/map) or https://example.com &amp; more\\*';
  expect(notePlainText(content)).toBe('Trip\n\nPack light and early\n\n[ ] Passport\n[x] Tickets\n• Shoes\n  • Boots\n1. First\n'
    + 'See the map (https://example.com/map) or https://example.com & more*');
  expect(noteExportText({ title: 'Trip', content: '' })).toBe('Trip\n');
  expect(noteExportText({ title: 'Trip', content: 'Hello' })).toBe('Trip\n\nHello\n');
});

test('reads plain text from notes saved as rich documents', () => {
  const content = RICH_DOCUMENT_PREFIX + JSON.stringify({
    document: { type: 'doc', content: [] }, markdown: '- [x] Done\n\n<u>Underlined</u>',
  });
  expect(notePlainText(content)).toBe('[x] Done\n\nUnderlined');
});

test('builds safe export file names and unique copy titles', () => {
  expect(exportFileName('Plans: 2026/27?')).toBe('Plans- 2026-27-.txt');
  expect(exportFileName('  ')).toBe('Note.txt');
  expect(exportFileName('Tab\tand\u0007bell')).toBe('Tabandbell.txt');
  expect(duplicateTitle('Plans', ['Plans'])).toBe('Plans copy');
  expect(duplicateTitle('Plans', ['Plans', 'plans copy', 'Plans copy 2'])).toBe('Plans copy 3');
  expect(duplicateTitle('x'.repeat(255), []).length).toBeLessThanOrEqual(255);
});

const item = (text, checked, nested) => ({
  type: 'taskItem', attrs: { checked },
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }, ...(nested ? [nested] : [])],
});
const checklistDocument = {
  type: 'doc',
  content: [{
    type: 'taskList',
    content: [item('A', true), item('B', false, { type: 'taskList', content: [item('B1', true), item('B2', false)] }), item('C', true), item('D', false)],
  }],
};

test('moves checked items to the bottom of each checklist, keeping their order', () => {
  const sorted = moveCheckedToBottom(checklistDocument);
  const texts = (list) => list.content.map((entry) => entry.content[0].content[0].text);
  expect(texts(sorted.content[0])).toEqual(['B', 'D', 'A', 'C']);
  expect(texts(sorted.content[0].content[0].content[1])).toEqual(['B2', 'B1']);
});

test('converts checklists, including nested ones, to bulleted lists', () => {
  expect(hasChecklist(checklistDocument)).toBe(true);
  const bullets = checklistToBullets(checklistDocument);
  expect(hasChecklist(bullets)).toBe(false);
  expect(bullets.content[0].type).toBe('bulletList');
  expect(bullets.content[0].content[1].content[1].type).toBe('bulletList');
  expect(bullets.content[0].content[1].content[1].content[0].type).toBe('listItem');
  expect(JSON.stringify(bullets)).not.toContain('checked');
});

test('applies a document change as one undoable step and keeps the cursor', () => {
  const editor = new Editor({ extensions: NOTE_EXTENSIONS, content: checklistDocument });
  editor.commands.setTextSelection(4);
  expect(transformNoteDocument(editor, checklistToBullets)).toBe(true);
  expect(editor.getJSON().content[0].type).toBe('bulletList');
  expect(editor.state.selection.from).toBe(4);
  expect(transformNoteDocument(editor, checklistToBullets)).toBe(false);
  editor.commands.undo();
  expect(editor.getJSON().content[0].type).toBe('taskList');
  editor.destroy();
});
