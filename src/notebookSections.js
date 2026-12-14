// Sections of a notebook: each starts with a heading, so it folds like any
// heading section of a note (see NoteSections.js).
import { TextSelection } from '@tiptap/pm/state';

// Inserts a section at the cursor: a heading named `title`, then `blocks` and
// an empty line to write in. The heading's text is selected, so typing renames
// the section. Returns the chain, for the caller to run.
export function insertNamedSection(chain, title, blocks = []) {
  return chain.insertContent([
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: title }] },
    ...blocks,
    { type: 'paragraph' },
  ]).command(({ tr }) => {
    // The cursor ends after the inserted blocks; the new heading is the last one
    // with this title before it.
    const cursor = tr.selection.from;
    let start = null;
    let size = 0;
    tr.doc.descendants((node, position) => {
      if (position >= cursor) return false;
      if (node.type.name === 'heading' && node.textContent === title) {
        start = position;
        size = node.nodeSize;
      }
      return !node.isTextblock;
    });
    if (start !== null) tr.setSelection(TextSelection.create(tr.doc, start + 1, start + size - 1));
    return true;
  });
}
