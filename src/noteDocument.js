// Note storage formats and the rich-text (TipTap) schema shared by the note views.
import { Extension, getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { BULLET_STYLES, NoteListHierarchy } from './NoteListHierarchy';
import { NoteSections } from './NoteSections';

export const RICH_MARKDOWN_PREFIX = '<!-- shah-family-note-format:1 -->\n';

export const RICH_DOCUMENT_PREFIX = '<!-- shah-family-note-format:2 -->\n';

export const HEADING_LEVELS = [1, 2, 3];

const ListStyles = Extension.create({
  name: 'listStyles',
  addGlobalAttributes() {
    return [{
      types: ['bulletList'],
      attributes: {
        bulletStyle: {
          default: null,
          parseHTML: (element) => BULLET_STYLES.includes(element.style.listStyleType) ? element.style.listStyleType : null,
          renderHTML: ({ bulletStyle }) => BULLET_STYLES.includes(bulletStyle) ? { style: `list-style-type: ${bulletStyle}` } : {},
        },
        autoBulletStyle: {
          default: false,
          parseHTML: (element) => element.getAttribute('data-auto-bullet-style') === 'true',
          renderHTML: ({ autoBulletStyle }) => autoBulletStyle ? { 'data-auto-bullet-style': 'true' } : {},
        },
      },
    }, {
      types: ['orderedList'],
      attributes: {
        autoOrderedStyle: {
          default: false,
          parseHTML: (element) => element.getAttribute('data-auto-ordered-style') === 'true',
          renderHTML: ({ autoOrderedStyle }) => autoOrderedStyle ? { 'data-auto-ordered-style': 'true' } : {},
        },
      },
    }];
  },
});

// Cmd/Ctrl+Enter checks or unchecks the checklist item at the cursor. Elsewhere
// it falls through to the usual line break.
const ChecklistShortcuts = Extension.create({
  name: 'checklistShortcuts',
  priority: 120,
  addKeyboardShortcuts() {
    return {
      'Mod-Enter': () => {
        const { state, view } = this.editor;
        const { $from } = state.selection;
        for (let depth = $from.depth; depth > 0; depth -= 1) {
          const node = $from.node(depth);
          if (node.type.name !== 'taskItem') continue;
          view.dispatch(state.tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: !node.attrs.checked }));
          return true;
        }
        return false;
      },
    };
  },
});

export const NOTE_EXTENSIONS = [
  StarterKit.configure({
    // Links open from the link editor, so clicking inside a note still places the cursor.
    link: {
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      defaultProtocol: 'https',
      HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
    },
  }),
  Markdown.configure({ markedOptions: { breaks: true } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  ListStyles,
  NoteListHierarchy,
  NoteSections,
  ChecklistShortcuts,
];

const NOTE_SCHEMA = getSchema(NOTE_EXTENSIONS);

export function currentList(editor) {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (['bulletList', 'orderedList', 'taskList'].includes(node.type.name)) return node;
  }
  return null;
}

export function richDocument(content) {
  if (!content.startsWith(RICH_DOCUMENT_PREFIX)) return null;
  try {
    const data = JSON.parse(content.slice(RICH_DOCUMENT_PREFIX.length));
    if (data && typeof data.markdown === 'string' && data.document?.type === 'doc'
      && Array.isArray(data.document.content)) return data;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  return false;
}

export function validDocument(document) {
  try {
    NOTE_SCHEMA.nodeFromJSON(document).check();
    return true;
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return false;
    throw error;
  }
}

export function notePreview(content = '') {
  const stored = richDocument(content);
  if (stored === false) return 'Unable to display note: invalid saved format.';
  if (stored) content = RICH_MARKDOWN_PREFIX + stored.markdown;
  return content.startsWith(RICH_MARKDOWN_PREFIX)
    ? content.slice(RICH_MARKDOWN_PREFIX.length).replace(/<\/?u>/gi, '')
      .replace(/&(lt|gt|amp|quot|#39);/g, (entity) => ({
        '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'",
      }[entity]))
    : content;
}

// One-line plain-text preview for the note list: no markdown markers or HTML entities.
export function noteListText(content) {
  return notePreview(content)
    .replace(/&nbsp;|&#160;/gi, ' ')
    .split('\n')
    .map((line) => line
      .replace(/^\s*(#{1,6}\s+|>\s*|[-*+]\s+(\[[ xX]\]\s+)?|\d+\.\s+|[a-zA-Z]\.\s+)/, '')
      .replace(/\*\*|__|~~|`/g, '')
      .replace(/^-{3,}$/, '')
      .trim())
    .filter(Boolean)
    .join(' ');
}

export function hasUnderline(node) {
  return node.marks?.some((mark) => mark.type === 'underline')
    || node.content?.some(hasUnderline);
}

export function hasStyledList(node) {
  return (node.type === 'bulletList' && BULLET_STYLES.includes(node.attrs?.bulletStyle))
    || (node.type === 'orderedList' && ['a', 'A', 'i', 'I'].includes(node.attrs?.type))
    || node.content?.some(hasStyledList);
}

export function hasNestedList(node, insideList = false) {
  const isList = ['bulletList', 'orderedList', 'taskList'].includes(node.type);
  return (isList && insideList) || node.content?.some((child) => hasNestedList(child, insideList || isList));
}

export function hasMixedLists(node, types = new Set()) {
  if (['bulletList', 'orderedList', 'taskList'].includes(node.type)) types.add(node.type);
  return types.size > 1 || node.content?.some((child) => hasMixedLists(child, types));
}
