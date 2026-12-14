// Rich-text note editor (inline or in a dialog) and its formatting toolbar.
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import FormDialog from './FormDialog';
import { canIndentList, canOutdentList, indentList, outdentList } from './NoteListHierarchy';
import { expandNoteSections } from './NoteSections';
import { checklistToBullets, moveCheckedToBottom, parseTags, transformNoteDocument } from './noteActions';
import { HEADING_LEVELS, NOTE_EXTENSIONS, RICH_DOCUMENT_PREFIX, RICH_MARKDOWN_PREFIX, currentList, hasMixedLists, hasNestedList, hasStyledList, hasUnderline, richDocument, validDocument } from './noteDocument';

export const NoteEditor = forwardRef(function NoteEditor({ note, groupNames, onSave, onRefresh, onClose, onPersisted, onEditorReady, editorKey, metadataEdit, onCloseMetadata, inline = false, disabled = false, visible = true }, ref) {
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
          tags: parseTags(current.tags),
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

  const reportSaveError = useCallback((err) => {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    setStatus(err.message.startsWith('Saved,') ? 'Saved' : offline ? 'Offline – saves when you reconnect' : 'Not saved');
    setError(offline && !err.message.startsWith('Saved,') ? '' : err.message);
  }, []);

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
      if (draft.current.title.trim()) save().catch(reportSaveError);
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
      reportSaveError(err);
      return false;
    }
  }, [save, reportSaveError]);

  // Save straight away, without waiting for the typing pause, when the page is
  // hidden or closed, and retry when the connection comes back.
  useEffect(() => {
    function saveNow() {
      if (version.current !== savedVersion.current && draft.current.title.trim()) flush();
    }
    function visibilityChange() {
      if (document.visibilityState === 'hidden') saveNow();
    }
    document.addEventListener('visibilitychange', visibilityChange);
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('online', saveNow);
    return () => {
      document.removeEventListener('visibilitychange', visibilityChange);
      window.removeEventListener('pagehide', saveNow);
      window.removeEventListener('online', saveNow);
    };
  }, [flush]);

  // `draft()` is the text being edited, including changes not yet saved.
  useImperativeHandle(ref, () => ({ flush, draft: () => ({ ...draft.current }) }), [flush]);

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
  const groupField = <><label>Group <span className="help-text">(choose an existing group or enter a new name)</span>
    <input list={groupOptionsId} placeholder="e.g. Family plans" maxLength={100} value={groupName}
      onChange={(event) => update('groupName', event.target.value)} /></label>
    <datalist id={groupOptionsId}>{groupNames.map((name) => <option key={name} value={name} />)}</datalist></>;
  const tagsField = <label>Tags <span className="help-text">(comma-separated, e.g. #work, #ideas)</span>
    <input placeholder="Tags (comma-separated)" value={tags} onChange={(event) => update('tags', event.target.value)} /></label>;

  const form = <form className={`nr-form${inline ? ' nr-inline-editor' : ''}`} onSubmit={(event) => event.preventDefault()}>
      {!inline && <NoteFormatting editor={editor} disabled={disabled || invalidContent} />}
      {/* In the notes list the title sits above the text, editable in place; Enter moves into the note. */}
      {inline ? <input className="nr-note-title-input" aria-label="Note title" placeholder="Add a title" maxLength={255}
        value={title} readOnly={disabled || note.access === 'view'}
        onChange={(event) => update('title', event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            editor?.commands.focus('start');
          }
        }} /> : titleField}
      {!inline && <label htmlFor={contentId}>Note</label>}
      {invalidContent && <p className="form-error" role="alert">This note has an invalid saved format and cannot be edited.</p>}
      <EditorContent editor={editor} className="nr-rich-editor" />
      {!inline && <>{groupField}{tagsField}</>}
      {(!inline || status !== 'Saved') && <div className="form-footer"><span role="status">{status}</span>
        {error && !error.startsWith('Saved,') && <button className="form-button form-button-secondary" type="button" onClick={flush}>Retry saving</button>}
      </div>}
      {error && <p className="form-error" role="alert">{error.startsWith('Saved,') ? error : `Failed to save note: ${error}`}</p>}
    </form>;
  return inline ? <>{form}{metadataEdit && <FormDialog
    title={metadataEdit === 'title' ? 'Rename note' : metadataEdit === 'groupName' ? 'Add or edit group' : 'Add or edit tags'}
    description="Changes save automatically after a short pause." onClose={finishMetadata} isBusy={closingMetadata}>
    <form className="nr-form" onSubmit={(event) => { event.preventDefault(); finishMetadata(); }}>
      <fieldset className="nr-note-editor-fields" disabled={closingMetadata}>
        {metadataEdit === 'title' ? titleField : metadataEdit === 'groupName' ? groupField : tagsField}
      </fieldset>
      <div className="form-footer"><span role="status">{status}</span>
        <button className="form-button form-button-primary" type="submit" disabled={closingMetadata}>Done</button>
      </div>
      {error && <p className="form-error" role="alert">{error.startsWith('Saved,') ? error : `Failed to save note: ${error}`}</p>}
    </form>
  </FormDialog>}</> : <FormDialog title={note.id ? 'Edit note' : 'New note'} description="Changes save automatically after a short pause." onClose={finish}>{form}</FormDialog>;
});

const SHORTCUT_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘' : 'Ctrl+';

const SHORTCUTS = {
  Title: 'Alt+1', Heading: 'Alt+2', Subheading: 'Alt+3', Body: 'Alt+0',
  Bullets: 'Shift+8', Numbers: 'Shift+7', Checklist: 'Shift+9',
  Bold: 'B', Italic: 'I', Underline: 'U', Strikethrough: 'Shift+S', 'Link…': 'K',
};

function containsChecklist(doc) {
  let found = false;
  doc.descendants((node) => {
    if (found || node.type.name === 'taskList') found = true;
    return !found;
  });
  return found;
}

// Adds https:// to bare addresses like "example.com"; leaves mailto:, tel: and full URLs alone.
function linkAddress(value) {
  const href = value.trim();
  if (!href || /^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('/') || href.startsWith('#')) return href;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(href) ? `mailto:${href}` : `https://${href}`;
}

export function NoteFormatting({ editor, disabled }) {
  const unavailable = !editor || disabled;
  const toolbar = useRef(null);
  const [linkDraft, setLinkDraft] = useState(null);
  const [linkError, setLinkError] = useState('');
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
        link: current.isActive('link'),
        linkHref: current.getAttributes('link').href || '',
        hasChecklist: containsChecklist(current.state.doc),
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
    setLinkDraft(null);
  }, [editor, disabled]);

  const openLinkEditor = useCallback(() => {
    if (!editor) return;
    setLinkError('');
    setLinkDraft(editor.getAttributes('link').href || '');
  }, [editor]);

  // Cmd/Ctrl+K in the note opens the link editor.
  useEffect(() => {
    const dom = editor && !disabled ? editor.view.dom : null;
    if (!dom) return undefined;
    function keyDown(event) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openLinkEditor();
      }
    }
    dom.addEventListener('keydown', keyDown);
    return () => dom.removeEventListener('keydown', keyDown);
  }, [editor, disabled, openLinkEditor]);

  function closeLinkEditor() {
    setLinkDraft(null);
    setLinkError('');
    editor?.commands.focus();
  }

  function applyLink() {
    const href = linkAddress(linkDraft || '');
    if (!href) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      closeLinkEditor();
      return;
    }
    if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+|tel:[\d+()\s-]+)$/i.test(href)) {
      setLinkError('Enter a web address, such as example.com, or an email address.');
      return;
    }
    const chain = editor.chain().focus();
    // With nothing selected, the address itself becomes the link text.
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({ type: 'text', text: href.replace(/^mailto:/i, ''), marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    closeLinkEditor();
  }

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
    ['Move checked to bottom', () => transformNoteDocument(editor, moveCheckedToBottom), undefined,
      { group: 'Checklist actions', needsChecklist: true }],
    ['Convert checklist to bullets', () => transformNoteDocument(editor, checklistToBullets), undefined,
      { needsChecklist: true }],
  ];
  const styles = [
    ['Bold', () => editor.chain().focus().toggleBold().run(), 'bold'],
    ['Italic', () => editor.chain().focus().toggleItalic().run(), 'italic'],
    ['Underline', () => editor.chain().focus().toggleUnderline().run(), 'underline'],
    ['Strikethrough', () => editor.chain().focus().toggleStrike().run(), 'strike'],
    ['Link…', openLinkEditor, 'link'],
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
          {options.map(([option, action, activeKey, extra = {}]) => <span key={option}>
            {option === 'Blockquote' && <span className="nr-format-group-label">Other blocks</span>}
            {extra.group && <span className="nr-format-group-label">{extra.group}</span>}
            <button type="button" disabled={unavailable || (extra.needsChecklist && !active?.hasChecklist)}
              aria-pressed={activeKey ? Boolean(active?.[activeKey]) : undefined}
              title={SHORTCUTS[option] ? `${option.replace('…', '')} (${SHORTCUT_KEY}${SHORTCUTS[option]})` : undefined}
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
      }}><span className="nr-format-glyph" aria-hidden="true">{label === 'Indent' ? '⇥' : '⇤'}</span>
      <span className="nr-format-label">{label}</span></button>)}
    {linkDraft !== null && editor && <div className="nr-link-editor" role="group" aria-label="Edit link">
      <input autoFocus type="text" inputMode="url" aria-label="Link address" placeholder="example.com"
        value={linkDraft} onChange={(event) => { setLinkDraft(event.target.value); setLinkError(''); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); applyLink(); }
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeLinkEditor(); }
        }} />
      <button type="button" onClick={applyLink}>Apply link</button>
      {active?.link && <>
        <a href={active.linkHref} target="_blank" rel="noopener noreferrer">Open link</a>
        <button type="button" onClick={() => {
          editor.chain().focus().extendMarkRange('link').unsetLink().run();
          closeLinkEditor();
        }}>Remove link</button>
      </>}
      <button type="button" onClick={closeLinkEditor}>Cancel</button>
      {linkError && <p className="form-error" role="alert">{linkError}</p>}
    </div>}
  </div>;
}
