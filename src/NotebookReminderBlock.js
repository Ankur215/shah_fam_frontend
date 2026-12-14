// A reminder section inside a notebook: real reminders (dates, repeats,
// notifications) placed between the notebook's text. The block keeps only its
// id in the notebook; each reminder stores the notebook and block it is in
// (notebook_id, block_id), so the reminders are not part of the text.
import { createContext, useContext, useRef } from 'react';
import { Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState } from '@tiptap/react';
import { NewReminderLine, ReminderLine } from './ReminderLine';
import { insertNamedSection } from './notebookSections';

export const NOTE_REMINDERS_NODE = 'noteReminders';

// What the reminder blocks of the open notebook need from the Notebook tab:
// its reminders and the actions on them. Without it a block only says where
// its reminders are.
export const NoteRemindersContext = createContext(null);

export function newBlockId() {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function noteReminderBlockIds(node) {
  const ids = [];
  (function visit(current) {
    if (current.type === NOTE_REMINDERS_NODE && current.attrs?.blockId) ids.push(current.attrs.blockId);
    current.content?.forEach(visit);
  }(node));
  return ids;
}

// Open reminders first, each group in the order chosen with ↑/↓.
export function blockOrder(items) {
  return [...items].sort((a, b) => Number(a.is_completed) - Number(b.is_completed) || a.sort_order - b.sort_order || a.id - b.id);
}

// The reminder lines of one section. Without `canReorder` (the Today list, which
// mixes sections) there is no ↑/↓.
export function NoteReminderLines({ items, context, onEnter, canReorder = true }) {
  const { busy, now, snoozeTime, onUpdateItem, onEditItem, onTrashItem, onSkipItem, onReorder } = context;
  // ↑/↓ swap a reminder with its neighbour when both can be edited and are
  // both open (or both completed), since completed reminders stay last.
  function neighbour(index, offset) {
    if (!canReorder) return null;
    const item = items[index];
    const other = items[index + offset];
    return other && item.access !== 'view' && other.access !== 'view' && other.is_completed === item.is_completed ? other : null;
  }
  function swap(item, other) {
    return () => onReorder(items.map((entry) => (entry.id === item.id ? other : entry.id === other.id ? item : entry).id));
  }
  return items.map((item, index) => {
    const above = neighbour(index, -1);
    const below = neighbour(index, 1);
    return <ReminderLine key={item.id} item={item} busy={busy} now={now} snoozeTime={snoozeTime}
      disabled={item.access === 'view'}
      onSave={(title) => onUpdateItem(item, { title })}
      onToggle={() => onUpdateItem(item, { is_completed: !item.is_completed })}
      onUpdate={(changes) => onUpdateItem(item, changes)}
      onDetails={() => onEditItem(item)}
      onTrash={() => onTrashItem(item)}
      onSkip={() => onSkipItem(item)}
      onEnter={onEnter}
      onMoveUp={above ? swap(item, above) : null} onMoveDown={below ? swap(item, below) : null} />;
  });
}

function NoteReminderBlockView({ node, deleteNode, editor }) {
  const context = useContext(NoteRemindersContext);
  const newLine = useRef(null);
  const { blockId } = node.attrs;
  if (!context) {
    return <NodeViewWrapper className="nr-note-reminders" contentEditable={false}>
      <p className="help-text">◷ Reminders: open this notebook in the Notebook tab to see and change them.</p>
    </NodeViewWrapper>;
  }
  const items = blockOrder(context.reminders.filter((item) => item.block_id === blockId));
  const canAdd = context.canEdit && editor.isEditable;
  return <NodeViewWrapper as="section" className="nr-note-reminders" contentEditable={false} aria-label="Reminders in this notebook">
    {canAdd && !items.length && <div className="nr-note-reminders-head">
      <span className="nr-note-reminders-title"><span aria-hidden="true">◷ </span>No reminders yet</span>
      <button type="button" className="nr-note-reminders-remove" onClick={deleteNode}>Remove reminders</button>
    </div>}
    <ul className="nr-lines" aria-label="Reminders">
      <NoteReminderLines items={items} context={context} onEnter={() => newLine.current?.focus()} />
      {canAdd && <NewReminderLine inputRef={newLine} busy={context.busy} now={context.now}
        label="Add a reminder to this notebook" placeholder="Add a reminder (try “Friday 9am every month”)"
        onAdd={(fields) => context.onAdd(fields, blockId)} />}
    </ul>
    {!items.length && !canAdd && <p className="help-text">◷ No reminders here yet.</p>}
  </NodeViewWrapper>;
}

export const NoteReminderBlock = Node.create({
  name: NOTE_REMINDERS_NODE,
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return {
      blockId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-block-id'),
        renderHTML: ({ blockId }) => ({ 'data-block-id': blockId }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-note-reminders]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-note-reminders': 'true' }];
  },
  // Reminders are not part of the note's text, so copies and exports leave them out.
  renderMarkdown: () => '',
  addCommands() {
    return {
      // A "Reminders" heading with the block under it, so the section folds
      // like any other heading section.
      insertNoteReminders: (blockId = newBlockId()) => ({ chain }) =>
        insertNamedSection(chain(), 'Reminders', [{ type: NOTE_REMINDERS_NODE, attrs: { blockId } }]).run(),
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(NoteReminderBlockView);
  },
});

// Reminders of the open notebook whose section was removed from its text (they
// are kept, and still notify and show on the Today page), with a way to put the
// section back.
export function LooseNoteReminders({ editor }) {
  const context = useContext(NoteRemindersContext);
  const blockIds = useEditorState({
    editor,
    selector: ({ editor: current }) => (current ? noteReminderBlockIds(current.getJSON()).join(' ') : ''),
  });
  if (!context || !editor) return null;
  const present = new Set((blockIds || '').split(' '));
  const loose = blockOrder(context.reminders.filter((item) => !present.has(item.block_id)));
  if (!loose.length) return null;
  const missingBlocks = [...new Set(loose.map((item) => item.block_id))];
  return <section className="nr-note-reminders nr-note-reminders-loose" aria-label="Reminders removed from the notebook text">
    <div className="nr-note-reminders-head">
      <span className="nr-note-reminders-title">Reminders whose section was removed</span>
      {context.canEdit && editor.isEditable && <button type="button" onClick={() => {
        const end = editor.state.doc.content.size;
        editor.chain().insertContentAt(end, missingBlocks.map((blockId) => ({ type: NOTE_REMINDERS_NODE, attrs: { blockId } })))
          .run();
      }}>Put back in the notebook</button>}
    </div>
    <ul className="nr-lines" aria-label="Reminders removed from the notebook text">
      <NoteReminderLines items={loose} context={context} />
    </ul>
  </section>;
}
