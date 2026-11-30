// Rich-text note editor (inline or in a dialog) and its formatting toolbar.
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import FormDialog from './FormDialog';
import { canIndentList, canOutdentList, indentList, outdentList } from './NoteListHierarchy';
import { expandNoteSections } from './NoteSections';
import { HEADING_LEVELS, NOTE_EXTENSIONS, RICH_DOCUMENT_PREFIX, RICH_MARKDOWN_PREFIX, currentList, hasMixedLists, hasNestedList, hasStyledList, hasUnderline, richDocument, validDocument } from './noteDocument';

export const NoteEditor = forwardRef(function NoteEditor({ note, groupNames, onSave, onRefresh, onClose, onPersisted, onEditorReady, editorKey, metadataEdit, onEditTitle, onCloseMetadata, inline = false, disabled = false, visible = true }, ref) {
  const storedDocument = useMemo(() => richDocument(note.content || ''), [note.content]);
  const invalidContent = useMemo(() => storedDocument === false
    || (storedDocument && !validDocument(storedDocument.document)), [storedDocument]);
  const [title, setTitle] = useState(note.title || '');
  const [content, setContent] = useState(note.content || '');
  const [tags, setTags] = useState(note.tags?.join(', ') || '');
  const [groupName, setGroupName] = useState(note.group_name || '');
  const [status, setStatus] = useState(note.id ? 'Saved' : 'Add a title to start saving');
  const [error, setError] = useState('');
  const [closingMetadata, setClosingMetadata] = useState(false);
  const contentId = useId();
  const groupOptionsId = useId();
  const draft = useRef({ title, content, tags, groupName });
  const id = useRef(note.id);
  const version = useRef(0);
  const savedVersion = useRef(0);
  const saving = useRef(null);
  const timer = useRef(null);

  const save = useCallback(async () => {
    if (saving.current) {
      await saving.current;
      if (savedVersion.current === version.current) return;
    }
    if (savedVersion.current === version.current) return;
    if (!draft.current.title.trim()) {
      if (version.current) throw new Error('Add a title before saving your note.');
      return;
    }
    saving.current = (async () => {
      while (savedVersion.current !== version.current) {
        const currentVersion = version.current;
        const current = draft.current;
        setStatus('Saving...');
        id.current = await onSave(id.current, {
          title: current.title,
          content: current.content,
          tags: current.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
          group_name: current.groupName.trim() || null,
        });
        if (onPersisted) onPersisted(id.current);
        savedVersion.current = currentVersion;
      }
      setStatus('Saved');
      setError('');
      try {
        await onRefresh();
      } catch (err) {
        throw new Error(`Saved, but could not refresh the list: ${err.message}`);
      }
    })();
    try { await saving.current; } finally { saving.current = null; }
  }, [onSave, onRefresh, onPersisted]);

  function update(field, value) {
    draft.current = { ...draft.current, [field]: value };
    version.current += 1;
    setStatus(draft.current.title.trim() ? 'Unsaved changes' : 'Add a title to save your changes');
    setError('');
    if (field === 'title') setTitle(value);
    if (field === 'content') setContent(value);
    if (field === 'tags') setTags(value);
    if (field === 'groupName') setGroupName(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (draft.current.title.trim()) save().catch((err) => {
        setStatus(err.message.startsWith('Saved,') ? 'Saved' : 'Not saved');
        setError(err.message);
      });
    }, 700);
  }

  const editor = useEditor({
    extensions: NOTE_EXTENSIONS,
    // Older notes treated HTML as literal text rather than markup.
    content: invalidContent ? '' : storedDocument ? storedDocument.document : (note.content || '').startsWith(RICH_MARKDOWN_PREFIX)
      ? note.content.slice(RICH_MARKDOWN_PREFIX.length)
      : (note.content || '').replace(/</g, '&lt;'),
    contentType: storedDocument && !invalidContent ? 'json' : 'markdown',
    editable: !disabled && !invalidContent,
    editorProps: {
      attributes: { id: contentId, role: 'textbox', 'aria-label': 'Note content', 'aria-multiline': 'true' },
    },
    onUpdate: ({ editor: currentEditor }) => {
      const markdown = currentEditor.getMarkdown();
      const document = currentEditor.getJSON();
      update('content', hasStyledList(document) || hasNestedList(document) || hasMixedLists(document)
        ? RICH_DOCUMENT_PREFIX + JSON.stringify({ document, markdown })
        : hasUnderline(document) ? RICH_MARKDOWN_PREFIX + markdown : markdown);
    },
  });

  useEffect(() => {
    if (editor) editor.setEditable(!disabled && !invalidContent, false);
  }, [editor, disabled, invalidContent]);

  useEffect(() => {
    if (editor && !visible) expandNoteSections(editor);
  }, [editor, visible]);

  useEffect(() => {
    if (!onEditorReady || !editor || invalidContent) return undefined;
    onEditorReady({ key: editorKey, editor });
    return () => onEditorReady(null);
  }, [editor, editorKey, onEditorReady, invalidContent]);

  useEffect(() => {
    function warnBeforeLeaving(event) {
      if (version.current !== savedVersion.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    }
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('beforeunload', warnBeforeLeaving);
    };
  }, []);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    try {
      await save();
      return true;
    } catch (err) {
      setStatus(err.message.startsWith('Saved,') ? 'Saved' : 'Not saved');
      setError(err.message);
      return false;
    }
  }, [save]);

  useImperativeHandle(ref, () => ({ flush }), [flush]);

  async function finish() {
    if (await flush() && onClose) onClose();
  }

  async function finishMetadata() {
    if (closingMetadata) return;
    setClosingMetadata(true);
    try {
      if (await flush()) onCloseMetadata();
    } finally {
      setClosingMetadata(false);
    }
  }

  const titleField = <label>Title<input placeholder="Note title" maxLength={255} value={title}
    onChange={(event) => update('title', event.target.value)} /></label>;
  const groupField = <><label>Group <span className="nr-help">(choose an existing group or enter a new name)</span>
    <input list={groupOptionsId} placeholder="e.g. Family plans" maxLength={100} value={groupName}
      onChange={(event) => update('groupName', event.target.value)} /></label>
    <datalist id={groupOptionsId}>{groupNames.map((name) => <option key={name} value={name} />)}</datalist></>;
  const tagsField = <label>Tags <span className="nr-help">(comma-separated)</span>
    <input placeholder="Tags (comma-separated)" value={tags} onChange={(event) => update('tags', event.target.value)} /></label>;

  const form = <form className={`nr-form${inline ? ' nr-inline-editor' : ''}`} onSubmit={(event) => event.preventDefault()}>
      {!inline && <NoteFormatting editor={editor} disabled={disabled || invalidContent} />}
      {inline ? !title.trim() && <button className="nr-link" type="button" onClick={onEditTitle}>Add title</button> : titleField}
      {!inline && <label htmlFor={contentId}>Note</label>}
      {invalidContent && <p className="nr-error" role="alert">This note has an invalid saved format and cannot be edited.</p>}
      <EditorContent editor={editor} className="nr-rich-editor" />
      {!inline && <>{groupField}{tagsField}</>}
      {(!inline || status !== 'Saved') && <div className="nr-form-footer"><span role="status">{status}</span>
        {error && !error.startsWith('Saved,') && <button className="nr-button nr-button-secondary" type="button" onClick={flush}>Retry saving</button>}
      </div>}
      {error && <p className="nr-error" role="alert">{error.startsWith('Saved,') ? error : `Failed to save note: ${error}`}</p>}
    </form>;
  return inline ? <>{form}{metadataEdit && <FormDialog
    title={metadataEdit === 'title' ? 'Rename note' : metadataEdit === 'groupName' ? 'Add or edit group' : 'Add or edit tags'}
    description="Changes save automatically after a short pause." onClose={finishMetadata} isBusy={closingMetadata}>
    <form className="nr-form" onSubmit={(event) => { event.preventDefault(); finishMetadata(); }}>
      <fieldset className="nr-note-editor-fields" disabled={closingMetadata}>
        {metadataEdit === 'title' ? titleField : metadataEdit === 'groupName' ? groupField : tagsField}
      </fieldset>
      <div className="nr-form-footer"><span role="status">{status}</span>
        <button className="nr-button nr-button-primary" type="submit" disabled={closingMetadata}>Done</button>
      </div>
      {error && <p className="nr-error" role="alert">{error.startsWith('Saved,') ? error : `Failed to save note: ${error}`}</p>}
    </form>
  </FormDialog>}</> : <FormDialog title={note.id ? 'Edit note' : 'New note'} description="Changes save automatically after a short pause." onClose={finish}>{form}</FormDialog>;
});

export function NoteFormatting({ editor, disabled }) {
  const unavailable = !editor || disabled;
  const toolbar = useRef(null);
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return {};
      const list = currentList(current);
      const isList = (type) => list?.type.name === type && current.isActive(type);
      const itemType = list && (list.type.name === 'taskList' ? 'taskItem' : 'listItem');
      return {
        ...Object.fromEntries(HEADING_LEVELS.map((level) =>
          [`heading${level}`, current.isActive('heading', { level })])),
        paragraph: current.isActive('paragraph'),
        blockquote: current.isActive('blockquote'),
        codeBlock: current.isActive('codeBlock'),
        bulletList: isList('bulletList'),
        orderedList: isList('orderedList'),
        taskList: isList('taskList'),
        canIndent: Boolean(itemType && canIndentList(current, itemType)),
        canOutdent: Boolean(itemType && canOutdentList(current, itemType)),
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
      };
    },
  });

  useEffect(() => {
    function dismiss(event) {
      if (!toolbar.current?.contains(event.target)) {
        toolbar.current?.querySelectorAll('details[open]').forEach((menu) => { menu.open = false; });
      }
    }
    function keyDown(event) {
      if (event.key !== 'Escape') return;
      const menu = toolbar.current?.querySelector('details[open]');
      if (menu) {
        menu.open = false;
        menu.querySelector('summary')?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', keyDown);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', keyDown);
    };
  }, []);

  useEffect(() => {
    toolbar.current?.querySelectorAll('details[open]').forEach((menu) => { menu.open = false; });
  }, [editor, disabled]);

  const headings = [
    ...HEADING_LEVELS.map((level) =>
      [['Title', 'Heading', 'Subheading'][level - 1],
        () => editor.chain().focus().setHeading({ level }).run(), `heading${level}`]),
    ['Body', () => editor.chain().focus().setParagraph().run(), 'paragraph'],
    ['Blockquote', () => editor.chain().focus().toggleBlockquote().run(), 'blockquote'],
    ['Code block', () => editor.chain().focus().toggleCodeBlock().run(), 'codeBlock'],
    ['Divider', () => editor.chain().focus().setHorizontalRule().run()],
  ];
  const lists = [
    ['Bullets', () => editor.chain().focus().toggleBulletList().run(), 'bulletList'],
    ['Numbers', () => editor.chain().focus().toggleOrderedList().run(), 'orderedList'],
    ['Checklist', () => editor.chain().focus().toggleTaskList().run(), 'taskList'],
  ];
  const styles = [
    ['Bold', () => editor.chain().focus().toggleBold().run(), 'bold'],
    ['Italic', () => editor.chain().focus().toggleItalic().run(), 'italic'],
    ['Underline', () => editor.chain().focus().toggleUnderline().run(), 'underline'],
    ['Strikethrough', () => editor.chain().focus().toggleStrike().run(), 'strike'],
  ];

  return <div ref={toolbar} className="nr-format" role="toolbar" aria-label="Note formatting">
    {[['Headings', headings], ['Lists', lists], ['Text styles', styles]].map(([label, options]) =>
      <details className="nr-format-menu" key={label}>
        <summary aria-disabled={unavailable} onClick={(event) => {
          if (unavailable) {
            event.preventDefault();
            return;
          }
          const menu = event.currentTarget.parentElement;
          if (!menu.open) {
            menu.parentElement.querySelectorAll('.nr-format-menu').forEach((other) => {
              if (other !== menu) other.open = false;
            });
          }
        }}>{label}</summary>
        <div className="nr-format-options" aria-label={`${label} options`}>
          {options.map(([option, action, activeKey]) => <span key={option}>
            {option === 'Blockquote' && <span className="nr-format-group-label">Other blocks</span>}
            <button type="button" disabled={unavailable} aria-pressed={activeKey ? Boolean(active?.[activeKey]) : undefined}
              onMouseDown={(event) => event.preventDefault()} onClick={(event) => {
                action();
                event.currentTarget.closest('details').open = false;
              }}>{option}</button>
          </span>)}
        </div>
      </details>)}
    {['Outdent', 'Indent'].map((label) => <button key={label} type="button"
      title={`${label} list item (${label === 'Indent' ? 'Tab' : 'Shift+Tab'})`}
      disabled={unavailable || !(label === 'Indent' ? active?.canIndent : active?.canOutdent)}
      onMouseDown={(event) => event.preventDefault()} onClick={() => {
        const type = currentList(editor)?.type.name === 'taskList' ? 'taskItem' : 'listItem';
        if (label === 'Indent') indentList(editor, type);
        else outdentList(editor, type);
      }}>{label}</button>)}
  </div>;
}
