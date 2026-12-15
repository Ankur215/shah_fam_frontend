// The open notebook: its title, the formatting toolbar shared with notes, the
// Sections menu (a notes section or a reminders section, each under its own
// heading so it folds), and the text. Changes save after a short pause.
// toolbarStart and toolbarEnd (the page's back button and notebook actions)
// share the toolbar's row, so everything fits on one line.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { NoteFormatting } from './NoteEditor';
import { LooseNoteReminders } from './NotebookReminderBlock';
import { NOTEBOOK_EXTENSIONS, notebookContent, notebookEditorContent } from './notebookDocument';
import { insertNamedSection } from './notebookSections';

const SAVE_DELAY_MS = 700;

function NotebookSectionsMenu({ editor, canAddReminders }) {
  const menu = useRef(null);
  const unavailable = !editor || !editor.isEditable;

  useEffect(() => {
    function dismiss(event) {
      if (menu.current && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  function choose(insert) {
    insert();
    menu.current.open = false;
  }

  return <div className="nr-format" role="group" aria-label="Add a section">
    <details className="nr-format-menu" ref={menu}>
      <summary aria-disabled={unavailable} onClick={(event) => { if (unavailable) event.preventDefault(); }}>Sections</summary>
      <div className="nr-format-options" aria-label="Sections options">
        <button type="button" onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(() => insertNamedSection(editor.chain().focus(), 'Notes').run())}>Notes section</button>
        <button type="button" disabled={!canAddReminders} onMouseDown={(event) => event.preventDefault()}
          title={canAddReminders ? 'Reminders with due dates and notifications' : 'You can view this notebook but not change it.'}
          onClick={() => choose(() => editor.chain().focus().insertNoteReminders().run())}>Reminders section</button>
      </div>
    </details>
  </div>;
}

export const NotebookEditor = forwardRef(function NotebookEditor({
  notebook, canEdit, onSave, toolbarStart = null, toolbarEnd = null,
}, ref) {
  // Read once: the editor is keyed by notebook, and keeps its own text after that.
  const [loaded] = useState(() => notebookEditorContent(notebook.content || ''));
  const [title, setTitle] = useState(notebook.title || '');
  const [status, setStatus] = useState('Saved');
  const [error, setError] = useState('');
  const pending = useRef({});
  const saving = useRef(Promise.resolve());
  const timer = useRef(null);

  // Saves the pending changes, one save at a time. A blank title is kept back
  // (the rest still saves) until it is filled in.
  const save = useCallback(() => {
    clearTimeout(timer.current);
    saving.current = saving.current.then(async () => {
      const { title: pendingTitle, ...rest } = pending.current;
      const titleReady = pendingTitle === undefined || pendingTitle.trim();
      const changes = titleReady ? pending.current : rest;
      pending.current = titleReady ? {} : { title: pendingTitle };
      if (!Object.keys(changes).length) {
        if (!titleReady) setStatus('Add a title to save the notebook');
        return;
      }
      setStatus('Saving...');
      try {
        await onSave(changes);
        setStatus(Object.keys(pending.current).length ? 'Unsaved changes' : 'Saved');
        setError('');
      } catch (err) {
        pending.current = { ...changes, ...pending.current };
        setStatus('Not saved');
        setError(err.message);
      }
    });
    return saving.current;
  }, [onSave]);

  const update = useCallback((field, value) => {
    pending.current = { ...pending.current, [field]: value };
    setStatus('Unsaved changes');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  }, [save]);

  const editor = useEditor({
    extensions: NOTEBOOK_EXTENSIONS,
    content: loaded ? loaded.content : '',
    contentType: loaded ? loaded.contentType : 'markdown',
    editable: canEdit && Boolean(loaded),
    editorProps: { attributes: { role: 'textbox', 'aria-label': 'Notebook content', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: current }) => update('content', notebookContent(current)),
  });

  const flush = useCallback(async () => {
    await save();
    return !Object.keys(pending.current).length;
  }, [save]);

  useImperativeHandle(ref, () => ({ flush }), [flush]);

  // Unsaved changes are saved when the notebook closes, and the browser warns
  // before leaving the page while some are still waiting.
  useEffect(() => {
    function warnBeforeLeaving(event) {
      if (Object.keys(pending.current).length) {
        event.preventDefault();
        event.returnValue = '';
      }
    }
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeLeaving);
      if (Object.keys(pending.current).length) save();
    };
  }, [save]);

  return <div className="nr-form nr-inline-editor nb-editor">
    <div className="nb-toolbar">
      {toolbarStart}
      <NotebookSectionsMenu editor={editor} canAddReminders={canEdit && Boolean(loaded)} />
      <NoteFormatting editor={editor} disabled={!canEdit || !loaded} />
      {toolbarEnd}
    </div>
    <input className="nr-note-title-input" aria-label="Notebook title" placeholder="Add a title" maxLength={255}
      value={title} readOnly={!canEdit}
      onChange={(event) => { setTitle(event.target.value); update('title', event.target.value); }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          editor?.commands.focus('start');
        }
      }} />
    {!loaded && <p className="form-error" role="alert">This notebook has an invalid saved format and cannot be edited.</p>}
    <EditorContent editor={editor} className="nr-rich-editor" />
    <LooseNoteReminders editor={editor} />
    {status !== 'Saved' && <div className="form-footer"><span role="status">{status}</span>
      {error && <button className="form-button form-button-secondary" type="button" onClick={flush}>Retry saving</button>}
    </div>}
    {error && <p className="form-error" role="alert">Failed to save the notebook: {error}</p>}
  </div>;
});
