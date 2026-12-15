import { useCallback, useEffect, useRef, useState } from 'react';
import usePersistentState from './persistentState';
import UndoToast from './UndoToast';
import SelectionBar, { SelectBox } from './SelectionBar';
import RecentlyOpened, { useRecentlyOpened } from './RecentlyOpened';
import './DocumentsVault.css';
import { formatDate } from './dates';
import {
  AddIcon, DocumentIcon, DownloadIcon, EditIcon, MoveIcon, ShareIcon, StarIcon, TabIcon, TrashIcon,
  UploadIcon,
} from './icons';
import {
  createDocument, createFolder, deleteDocument, deleteFolder, downloadDocument, fetchDocuments, fetchFolders, getDocument, replaceDocumentFile,
  restoreDocument, toggleStarDocument, updateDocument, updateFolder,
} from './documentsApi';
import EmptyState from './EmptyState';
import SwipeRow from './SwipeRow';
import GroupHeader from './GroupHeader';
import ViewToggle from './ViewToggle';
import FileDropzone from './FileDropzone';
import FormDialog from './FormDialog';
import { fileRules, formatFileSize, isCancelled, nameFromFile } from './uploads';
import ModuleToolbar from './ModuleToolbar';
import ShareDialog from './Sharing';
import FolderCard, { FolderActionButton, FolderPath, SharedTag, StarFolderButton } from './FolderCard';
import useConfirm from './useConfirm';

// People see these on anything shared: "Shared" for the owner, "Shared by X" for everyone else.

// The tabs above the library. "All" lists every document; the others narrow it.
const FILTERS = [
  { id: 'all', label: 'All', icon: DocumentIcon, color: 'brown' },
  { id: 'starred', label: 'Starred', icon: StarIcon, color: 'amber' },
  { id: 'shared', label: 'Shared with me', icon: ShareIcon, color: 'teal' },
];

// How the Files list can be sorted. "Newest added" is the order the server sends.
const DOCUMENT_SORTS = [
  { id: 'newest', label: 'Newest added' },
  { id: 'oldest', label: 'Oldest added' },
  { id: 'name', label: 'Name (A–Z)' },
  { id: 'largest', label: 'Largest first' },
];

function sortDocuments(documents, sort) {
  const byName = (a, b) => a.name.localeCompare(b.name);
  const added = (doc) => doc.createdAt || '';
  const compare = {
    newest: (a, b) => added(b).localeCompare(added(a)) || byName(a, b),
    oldest: (a, b) => added(a).localeCompare(added(b)) || byName(a, b),
    name: byName,
    largest: (a, b) => (b.fileSize || 0) - (a.fileSize || 0) || byName(a, b),
  }[sort] || byName;
  return [...documents].sort(compare);
}

// Search looks at the name, notes, category and tags, so "renew" finds a
// passport whose notes say "Renew in March".
function documentMatches(doc, query) {
  return [doc.name, doc.description, doc.category, doc.tags]
    .some((value) => typeof value === 'string' && value.toLowerCase().includes(query));
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Runs `action` on each item; returns the ones it worked for and the first
// error (with how many failed), so one failure does not stop the rest.
async function eachOf(items, action) {
  const results = await Promise.allSettled(items.map(action));
  const done = items.filter((_item, index) => results[index].status === 'fulfilled');
  const failures = results.filter((result) => result.status === 'rejected');
  return { done, failed: failures.length, error: failures[0]?.reason };
}

// The ids of a folder and every folder inside it, at any depth.
function folderAndInside(folderId, folders) {
  const ids = new Set([folderId]);
  const stack = [folderId];
  while (stack.length) {
    const parentId = stack.pop();
    folders.forEach((folder) => {
      if (folder.parentFolderId === parentId && !ids.has(folder.id)) {
        ids.add(folder.id);
        stack.push(folder.id);
      }
    });
  }
  return ids;
}

// Folders something can be moved into: only your own (the server refuses the
// rest), and never a folder into itself or a folder inside it.
function moveTargets(folders, movingFolder = null) {
  const inside = movingFolder ? folderAndInside(movingFolder.id, folders) : new Set();
  return folders.filter((folder) => folder.isOwner !== false && !inside.has(folder.id));
}

// A colored badge with the kind of file, so a PDF, a photo and a spreadsheet
// are easy to tell apart in the list.
const FILE_KINDS = [
  { label: 'PDF', color: 'red', types: ['pdf'] },
  { label: 'IMG', color: 'purple', types: ['jpg', 'jpeg', 'png', 'heic'] },
  { label: 'DOC', color: 'blue', types: ['doc', 'docx'] },
  { label: 'XLS', color: 'green', types: ['xls', 'xlsx'] },
];

function fileKind(doc) {
  const type = (doc.documentType || doc.name.split('.').pop() || '').toLowerCase();
  return FILE_KINDS.find((kind) => kind.types.includes(type)) || { label: 'FILE', color: 'slate' };
}

function FileBadge({ doc, large = false }) {
  const kind = fileKind(doc);
  return <span className={`doc-file-badge${large ? ' doc-file-badge-large' : ''} icon-badge-${kind.color}`} aria-hidden="true">
    {kind.label}
  </span>;
}

function formatDocumentDate(value) {
  return value ? formatDate(value.slice(0, 10)) : '';
}

// "PDF · 240 KB · Added 1 Jan 2026", and the folder when the list mixes folders.
function documentDetails(doc, folderName) {
  return [
    fileKind(doc).label === 'FILE' ? (doc.documentType || '').toUpperCase() : fileKind(doc).label,
    formatFileSize(doc.fileSize),
    doc.createdAt && `Added ${formatDocumentDate(doc.createdAt)}`,
    folderName && `in ${folderName}`,
  ].filter(Boolean).join(' · ');
}

function folderPath(folder, folders) {
  const parts = [folder];
  const seen = new Set([folder.id]);
  let parent = folders.find((item) => item.id === folder.parentFolderId);
  while (parent && !seen.has(parent.id)) {
    parts.unshift(parent);
    seen.add(parent.id);
    const parentId = parent.parentFolderId;
    parent = folders.find((item) => item.id === parentId);
  }
  return parts;
}

function folderLabel(folder, folders) {
  return folderPath(folder, folders).map((item) => item.name).join(' / ');
}

// `choices` limits which folders are offered; their names show the full path.
function FolderSelect({ id, value, folders, onChange, label, choices = folders, noneLabel = 'No folder' }) {
  return (
    <select id={id} className="doc-form-input" aria-label={label}
      value={value || ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">{noneLabel}</option>
      {choices.map((folder) => <option key={folder.id} value={folder.id}>{folderLabel(folder, folders)}</option>)}
    </select>
  );
}

// The buttons for a document its owner can change: star, share, move, delete.
function DocumentActions({ doc, onStar, onEdit, onShare, onMove, onDelete }) {
  const editButton = <button type="button" className="item-action-button" onClick={() => onEdit(doc)} title="Edit details"
    aria-label={`Edit ${doc.name}`}>
    <EditIcon />
  </button>;
  // Someone it is shared with can edit its details with edit access; only the owner can do the rest.
  if (doc.isOwner === false) return doc.access === 'edit' ? <div className="item-actions">{editButton}</div> : null;
  return <div className="item-actions">
    <button type="button" className={`item-action-button${doc.isStarred ? ' item-starred' : ''}`}
      onClick={() => onStar(doc.id)} title={doc.isStarred ? 'Unstar' : 'Star'}
      aria-label={`${doc.isStarred ? 'Unstar' : 'Star'} ${doc.name}`} aria-pressed={Boolean(doc.isStarred)}>
      <StarIcon />
    </button>
    {editButton}
    <button type="button" className="item-action-button" onClick={() => onShare(doc)} title="Share" aria-label={`Share ${doc.name}`}>
      <ShareIcon />
    </button>
    <button type="button" className="item-action-button" onClick={() => onMove(doc)} title="Move to folder" aria-label={`Move ${doc.name}`}>
      <MoveIcon />
    </button>
    <button type="button" className="item-action-button item-action-danger" onClick={() => onDelete(doc)} title="Delete"
      aria-label={`Delete ${doc.name}`}>
      <TrashIcon />
    </button>
  </div>;
}

// The files in the open folder (or matching the search or filter), as a list
// or as cards.
// While picking (`selection.active`), each of your files has a tick box.
function DocumentLibrary({ documents, folders, showFolder, viewMode, onDocumentClick, actions, selection }) {
  const picking = selection?.active;
  const drag = (doc) => (doc.isOwner === false || picking ? {} : actions.dragProps({ kind: 'document', item: doc }));
  const tick = (doc) => picking && doc.isOwner !== false && <SelectBox label={`Select ${doc.name}`}
    checked={selection.isSelected(doc)} onChange={() => selection.toggle(doc)} />;
  const picked = (doc) => (picking && selection.isSelected(doc) ? ' is-selected' : '');
  // On a touch screen, your own files can be swiped: right to star or unstar,
  // left to delete (with Undo, like the Delete button). Not while picking.
  const swipe = (doc) => ({
    disabled: picking || doc.isOwner === false,
    right: { label: doc.isStarred ? 'Unstar' : 'Star', tone: 'favorite', run: () => actions.onStar(doc.id) },
    left: { label: 'Delete', tone: 'delete', run: () => actions.onDelete(doc) },
  });
  const folderName = (doc) => {
    if (!showFolder || !doc.folderId) return '';
    const folder = folders.find((item) => item.id === doc.folderId);
    return folder ? folderLabel(folder, folders) : '';
  };

  if (viewMode === 'grid') {
    return <ul className="doc-grid-view" aria-label="Files">
      {documents.map((doc) => (
        <SwipeRow key={doc.id} className={`doc-card${picked(doc)}`} {...drag(doc)} {...swipe(doc)}>
          {tick(doc)}
          <button type="button" className="doc-card-open" onClick={() => onDocumentClick(doc)} aria-label={doc.name}>
            <FileBadge doc={doc} large />
          </button>
          <div className="doc-card-body">
            <button type="button" className="doc-item-name doc-link" onClick={() => onDocumentClick(doc)} title={doc.name}>
              {doc.name}
            </button>
            <span className="doc-item-details">{documentDetails(doc, folderName(doc))}</span>
            <SharedTag item={doc} />
          </div>
          <DocumentActions doc={doc} {...actions} />
        </SwipeRow>
      ))}
    </ul>;
  }

  return <ul className="doc-list-view" aria-label="Files">
    {documents.map((doc) => (
      <SwipeRow key={doc.id} className={`doc-list-item${picked(doc)}`} {...drag(doc)} {...swipe(doc)}>
        {tick(doc)}
        <FileBadge doc={doc} />
        <div className="doc-item-text">
          <span className="doc-item-title">
            <button type="button" className="doc-item-name doc-link" onClick={() => onDocumentClick(doc)} title={doc.name}>
              {doc.name}
            </button>
            <SharedTag item={doc} />
          </span>
          <span className="doc-item-details">{documentDetails(doc, folderName(doc))}</span>
        </div>
        <DocumentActions doc={doc} {...actions} />
      </SwipeRow>
    ))}
  </ul>;
}

// Upload dialog
const DOCUMENT_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'doc', 'docx', 'xls', 'xlsx'];
const documentFileProblem = fileRules({
  extensions: DOCUMENT_EXTENSIONS, maxBytes: 100 * 1024 * 1024, typeText: 'PDF, JPG, PNG, HEIC, Word and Excel',
});

const fileKey = (file) => `${file.name}-${file.size}`;

// What went wrong with one upload, and the document that already has the
// file when the server says it is a duplicate the person can see.
function uploadFailure(error) {
  const id = error.data?.existingDocumentId;
  return {
    message: error.message || 'Upload failed. Please try again.',
    existing: id ? { id, name: error.data.existingName } : null,
  };
}

function ExistingDocumentLinks({ failures, onOpen }) {
  const seen = new Map();
  failures.forEach((failure) => { if (failure?.existing) seen.set(failure.existing.id, failure.existing); });
  if (!seen.size) return null;
  return <div className="doc-existing-links">
    {[...seen.values()].map((existing) => <button key={existing.id} type="button" className="doc-btn doc-btn-secondary"
      onClick={() => onOpen(existing.id)}>Open “{existing.name}”</button>)}
  </div>;
}

function UploadDialog({ isOpen, onClose, onUpload, onOpenExisting, folders, initialFolderId }) {
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState([]);
  const [failures, setFailures] = useState({});
  const [uploadError, setUploadError] = useState('');
  const [progress, setProgress] = useState(null);
  const [folderId, setFolderId] = useState(initialFolderId);
  const controller = useRef(null);
  const isUploading = progress !== null;
  useEffect(() => () => controller.current?.abort(), []);
  const single = files.length === 1;
  // A file the server refused shows its reason in the list until it is removed.
  const fileProblem = (file) => documentFileProblem(file) || failures[fileKey(file)]?.message || null;
  const usable = files.filter((file) => !documentFileProblem(file));

  function chooseFiles(next) {
    setFiles(next);
    setUploadError('');
    // Suggest a name from the file until the person types their own.
    if (!nameEdited) setName(next.length === 1 ? nameFromFile(next[0].name) : '');
  }

  async function handleUpload() {
    if (!files.length) return setUploadError('Please select a file.');
    if (!usable.length) return setUploadError(documentFileProblem(files[0]));
    if (single && !name.trim()) return setUploadError('Please enter a document name.');

    setUploadError('');
    setFailures({});
    const failed = {};
    const uploaded = new Set();
    controller.current = new AbortController();
    const { signal } = controller.current;
    for (const [index, file] of usable.entries()) {
      if (signal.aborted) break;
      setProgress({ index, count: usable.length, name: file.name, percent: 0 });
      try {
        // One at a time keeps progress readable and the server load small.
        // eslint-disable-next-line no-await-in-loop
        await onUpload({
          name: single ? name.trim() : nameFromFile(file.name) || file.name,
          description,
          file,
          folder_id: folderId,
        }, (percent) => setProgress({ index, count: usable.length, name: file.name, percent }), { signal });
        uploaded.add(file);
      } catch (error) {
        if (!isCancelled(error)) failed[fileKey(file)] = uploadFailure(error);
      }
    }
    controller.current = null;
    setProgress(null);
    const left = usable.filter((file) => !uploaded.has(file));
    if (!left.length) {
      onClose();
      return;
    }
    // Keep only what did not go up, with the reason, so it can be retried.
    setFiles(left);
    setFailures(failed);
    const failedCount = Object.keys(failed).length;
    const parts = [];
    if (uploaded.size) parts.push(`${uploaded.size} uploaded`);
    if (signal.aborted) parts.push(`upload cancelled; ${left.length} not uploaded`);
    else if (usable.length === 1) parts.push(Object.values(failed)[0].message);
    else parts.push(`${failedCount} could not be uploaded. Remove ${failedCount === 1 ? 'it' : 'them'} or try again`);
    const text = parts.join('; ');
    setUploadError(`${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? '' : '.'}`);
  }

  if (!isOpen) return null;

  return (
    <div className="doc-modal-overlay" onClick={isUploading ? undefined : onClose}>
      <div className="doc-modal" role="dialog" aria-modal="true" aria-labelledby="doc-upload-title" onClick={(e) => e.stopPropagation()}>
        <div className="doc-modal-header">
          <h2 id="doc-upload-title">Upload documents</h2>
          <button type="button" className="doc-modal-close" aria-label="Close" onClick={onClose} disabled={isUploading}>✕</button>
        </div>
        <div className="doc-modal-body">
          <div className="doc-form-group">
            <FileDropzone files={files} onChange={(next) => { chooseFiles(next); setFailures({}); }} disabled={isUploading}
              accept={DOCUMENT_EXTENSIONS.map((extension) => `.${extension}`).join(',')}
              fileProblem={fileProblem} inputLabel="Choose files" listLabel="Files to upload"
              hint="PDF, JPG, PNG, HEIC, Word or Excel · up to 100 MB each · several at once is fine" />
          </div>
          {files.length <= 1 ? <div className="doc-form-group">
            <label htmlFor="doc-name">Document name</label>
            <input
              id="doc-name"
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); setNameEdited(true); }}
              placeholder="e.g. Passport"
              className="doc-form-input"
              disabled={isUploading}
            />
          </div> : <p className="doc-form-hint">Each document is named after its file. You can rename them afterwards.</p>}
          <div className="doc-form-group">
            <label htmlFor="doc-description">Notes <span className="doc-optional">(optional)</span></label>
            <textarea
              id="doc-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={files.length > 1 ? 'Added to every document' : 'e.g. Renew before it expires'}
              className="doc-form-textarea"
              rows="3"
              disabled={isUploading}
            />
          </div>
          <div className="doc-form-group">
            <label htmlFor="doc-folder">Folder</label>
            <FolderSelect id="doc-folder" value={folderId} folders={folders} onChange={setFolderId} label="Folder" />
          </div>
          {isUploading && <UploadProgress progress={progress} />}
          {uploadError && <p className="doc-upload-error" role="alert">{uploadError}</p>}
          {!isUploading && <ExistingDocumentLinks failures={Object.values(failures)} onOpen={onOpenExisting} />}
        </div>
        <div className="doc-modal-footer">
          {isUploading
            ? <button type="button" className="doc-btn doc-btn-secondary" onClick={() => controller.current?.abort()}>Cancel upload</button>
            : <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose}>Cancel</button>}
          <button type="button" className="doc-btn doc-btn-primary" onClick={handleUpload} disabled={isUploading}>
            <UploadIcon /> {isUploading ? 'Uploading…' : usable.length > 1 ? `Upload ${usable.length} files` : 'Upload'}
          </button>
        </div>
      </div>
    </div>
  );
}

function UploadProgress({ progress }) {
  return <div className="upload-progress" role="status">
    <span>Uploading {progress.count > 1 ? `${progress.index + 1} of ${progress.count}: ` : ''}{progress.name}… {progress.percent}%</span>
    <progress max="100" value={progress.percent} aria-label="Upload progress" />
  </div>;
}

function DocumentPreview({ document, onClose, onReplaced, onOpenExisting }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [replacing, setReplacing] = useState(false);
  const [newFiles, setNewFiles] = useState([]);
  const [replaceError, setReplaceError] = useState('');
  const [replaceFailure, setReplaceFailure] = useState(null);
  const [progress, setProgress] = useState(null);
  const replaceController = useRef(null);
  useEffect(() => () => replaceController.current?.abort(), []);
  const canReplace = document.isOwner !== false || document.access === 'edit';

  async function replaceFile() {
    const file = newFiles[0];
    if (!file) return setReplaceError('Please select a file.');
    if (documentFileProblem(file)) return setReplaceError(documentFileProblem(file));
    setReplaceError('');
    setReplaceFailure(null);
    setProgress({ index: 0, count: 1, name: file.name, percent: 0 });
    replaceController.current = new AbortController();
    try {
      const updated = await replaceDocumentFile(document.id, file,
        (percent) => setProgress({ index: 0, count: 1, name: file.name, percent }), { signal: replaceController.current.signal });
      setReplacing(false);
      setNewFiles([]);
      onReplaced({ ...document, ...updated });
    } catch (failure) {
      if (isCancelled(failure)) {
        setReplaceError('Upload cancelled. The document still has its current file.');
      } else {
        const details = uploadFailure(failure);
        setReplaceError(details.message);
        // An earlier version of this same document needs no link.
        setReplaceFailure(details.existing?.id === document.id ? null : details);
      }
    } finally {
      replaceController.current = null;
      setProgress(null);
    }
  }
  const canPreview = ['application/pdf', 'image/jpeg', 'image/png'].includes(document.mimeType);

  useEffect(() => {
    let active = true;
    let objectUrl;
    setLoading(true);
    setError('');
    setUrl('');
    downloadDocument(document.id).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch((failure) => {
      if (active) setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [document.id, document.version]);

  const filename = `${document.name}${document.documentType && !document.name.toLowerCase().endsWith(`.${document.documentType}`) ? `.${document.documentType}` : ''}`;
  return (
    <div className="doc-modal-overlay" onClick={progress ? undefined : onClose}>
      <div className="doc-modal doc-preview-modal" role="dialog" aria-modal="true" aria-label={`Preview ${document.name}`} onClick={(event) => event.stopPropagation()}>
        <div className="doc-modal-header">
          <div className="doc-preview-heading">
            <h2>{document.name}{document.version > 1 && <span className="doc-version-tag">Version {document.version}</span>}</h2>
            <p className="doc-item-details">{documentDetails(document)} <SharedTag item={document} /></p>
          </div>
          <button type="button" className="doc-modal-close" aria-label="Close preview" onClick={onClose} disabled={Boolean(progress)}>✕</button>
        </div>
        <div className="doc-modal-body">
          {document.description && <p className="doc-preview-description">{document.description}</p>}
          {replacing && <div className="doc-replace-panel">
            <FileDropzone files={newFiles} onChange={(next) => { setNewFiles(next); setReplaceError(''); }} multiple={false}
              disabled={Boolean(progress)} accept={DOCUMENT_EXTENSIONS.map((extension) => `.${extension}`).join(',')}
              fileProblem={documentFileProblem} inputLabel="New file" listLabel="Replacement file"
              title="Choose the new file or drop it here"
              hint="The name, details and sharing stay the same. The current file is kept as an earlier version." />
            {progress && <UploadProgress progress={progress} />}
            {replaceError && <p className="doc-upload-error" role="alert">{replaceError}</p>}
            {!progress && <ExistingDocumentLinks failures={[replaceFailure]} onOpen={onOpenExisting} />}
            <div className="doc-replace-actions">
              {progress
                ? <button type="button" className="doc-btn doc-btn-secondary" onClick={() => replaceController.current?.abort()}>Cancel upload</button>
                : <button type="button" className="doc-btn doc-btn-secondary"
                  onClick={() => { setReplacing(false); setNewFiles([]); setReplaceError(''); }}>Cancel</button>}
              <button type="button" className="doc-btn doc-btn-primary" disabled={Boolean(progress)} onClick={replaceFile}>
                <UploadIcon /> {progress ? 'Uploading…' : 'Replace file'}</button>
            </div>
          </div>}
          {loading && <p>Loading file…</p>}
          {error && <p className="doc-upload-error" role="alert">{error}</p>}
          {url && canPreview && document.mimeType === 'application/pdf' &&
            <iframe className="doc-preview-frame" title={`Preview ${document.name}`} src={url} />}
          {url && canPreview && document.mimeType !== 'application/pdf' &&
            <img className="doc-preview-image" src={url} alt={document.name} />}
          {url && !canPreview && <p>Preview is not available for this file type. Download it to open it.</p>}
        </div>
        <div className="doc-modal-footer">
          {url && <a className="doc-btn doc-btn-primary" href={url} download={filename}><DownloadIcon /> Download</a>}
          {canReplace && !replacing && <button type="button" className="doc-btn doc-btn-secondary" onClick={() => setReplacing(true)}>
            <UploadIcon /> Replace file</button>}
          <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose} disabled={Boolean(progress)}>Close</button>
        </div>
      </div>
    </div>
  );
}

// Main component
export default function DocumentsVault({ searchRequest = null }) {
  const [confirm, confirmDialog] = useConfirm();
  const [documents, setDocuments] = useState([]);
  const [folders, setFolders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [currentFolderId, setCurrentFolderId] = useState(null);
  const [folderName, setFolderName] = useState('');
  const [isFolderDialogOpen, setIsFolderDialogOpen] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [actionError, setActionError] = useState('');
  const [previewDocument, setPreviewDocument] = useState(null);
  const [sharingTarget, setSharingTarget] = useState(null);
  const [movingDocuments, setMovingDocuments] = useState(null);
  const [editingDocument, setEditingDocument] = useState(null);
  const [renamingFolder, setRenamingFolder] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState('list');
  const [sort, setSort] = usePersistentState('documents.sort', 'newest',
    (value) => DOCUMENT_SORTS.some((item) => item.id === value));
  const [movingFolder, setMovingFolder] = useState(null);
  const [notice, setNotice] = useState(null);
  // What is being dragged ({ kind: 'document' | 'folder', item }) and the folder it is over.
  const dragged = useRef(null);
  const [dropTargetId, setDropTargetId] = useState(null);
  const [picking, setPicking] = useState(false);
  const [pickedIds, setPickedIds] = useState([]);
  const [recentIds, rememberOpened, clearRecent] = useRecentlyOpened('documents.recent');
  const openDocument = useCallback((doc) => {
    rememberOpened(doc.id);
    setPreviewDocument(doc);
  }, [rememberOpened]);
  const notify = useCallback((message, onUndo) => setNotice({ id: Date.now(), message, onUndo }), []);

  // A result chosen in "Search everything" opens the library filtered to it.
  useEffect(() => {
    if (!searchRequest) return;
    setSearchQuery(searchRequest.query || '');
    setFilter('all');
  }, [searchRequest]);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      try {
        const [first, foldersRes] = await Promise.all([fetchDocuments({ page: 1, perPage: 100 }), fetchFolders()]);
        const remaining = await Promise.all(
          Array.from({ length: Math.max(0, first.pagination.pages - 1) }, (_, index) =>
            fetchDocuments({ page: index + 2, perPage: 100 }))
        );
        if (active) {
          setDocuments([...(first.documents || []), ...remaining.flatMap((page) => page.documents || [])]);
          setFolders(foldersRes.folders || []);
        }
      } catch (error) {
        if (active) setActionError(`Could not load documents: ${error.message}`);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadData();
    return () => { active = false; };
  }, [reloadKey]);

  const restoreDeleted = useCallback(async (doc) => {
    try {
      setActionError('');
      const result = await restoreDocument(doc.id);
      setDocuments((prev) => [{ ...doc, folderId: result.folderId ?? null }, ...prev.filter((d) => d.id !== doc.id)]);
    } catch (error) {
      setActionError(`Could not bring back the document: ${error.message}`);
    }
  }, []);

  // No "are you sure?": the message that follows has an Undo.
  const handleDocumentDelete = useCallback(async (doc) => {
    try {
      setActionError('');
      await deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      notify(`Deleted “${doc.name}”.`, () => restoreDeleted(doc));
    } catch (error) {
      setActionError(`Could not delete the document: ${error.message}`);
    }
  }, [notify, restoreDeleted]);

  const handleDocumentStar = useCallback(async (docId) => {
    try {
      setActionError('');
      const result = await toggleStarDocument(docId);
      setDocuments((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, isStarred: result.isStarred } : d))
      );
    } catch (error) {
      setActionError(`Could not update the star: ${error.message}`);
    }
  }, []);

  const handleCreateDocument = useCallback(async (data, onProgress, options) => {
    const result = await createDocument(data, onProgress, options);
    setDocuments((prev) => [{
      ...result,
      isStarred: false,
    }, ...prev]);
  }, []);

  // Opens a document named in a duplicate warning. It is normally already in
  // the loaded list; otherwise it is fetched.
  const openExistingDocument = useCallback(async (id) => {
    const loaded = documents.find((doc) => doc.id === id);
    if (loaded) {
      setPreviewDocument(loaded);
      return;
    }
    try {
      setPreviewDocument(await getDocument(id));
    } catch (error) {
      setActionError(`Could not open the document: ${error.message}`);
    }
  }, [documents]);

  const handleFolderStar = useCallback(async (folder) => {
    try {
      setActionError('');
      const result = await updateFolder(folder.id, { isFavorite: !folder.isFavorite });
      setFolders((previous) => previous.map((item) =>
        item.id === folder.id ? { ...item, isFavorite: result.isFavorite } : item));
    } catch (error) {
      setActionError(`Could not update the folder star: ${error.message}`);
    }
  }, []);

  const nameOfFolder = (folderId) => folders.find((item) => item.id === folderId)?.name || 'All documents';

  const moveDocumentTo = async (doc, folderId, { undoable = true } = {}) => {
    const from = doc.folderId ?? null;
    try {
      setActionError('');
      await updateDocument(doc.id, { folder_id: folderId });
      setDocuments((previous) => previous.map((item) => (item.id === doc.id ? { ...item, folderId } : item)));
      if (undoable) notify(`Moved “${doc.name}” to ${nameOfFolder(folderId)}.`, () => moveDocumentTo({ ...doc, folderId }, from, { undoable: false }));
    } catch (error) {
      setActionError(`Could not move the document: ${error.message}`);
    }
  };

  const moveFolderTo = async (folder, parentId, { undoable = true } = {}) => {
    const from = folder.parentFolderId ?? null;
    try {
      setActionError('');
      await updateFolder(folder.id, { parentFolderId: parentId });
      setFolders((previous) => previous.map((item) => (item.id === folder.id ? { ...item, parentFolderId: parentId } : item)));
      if (undoable) notify(`Moved “${folder.name}” to ${nameOfFolder(parentId)}.`, () => moveFolderTo({ ...folder, parentFolderId: parentId }, from, { undoable: false }));
    } catch (error) {
      setActionError(`Could not move the folder: ${error.message}`);
    }
  };

  // Drag a file or a folder onto one of your folders to move it there
  // (a mouse feature: on phones the Move button does the same).
  const canDropOn = (folder) => {
    const source = dragged.current;
    if (!source || folder.isOwner === false) return false;
    if (source.kind === 'document') return (source.item.folderId ?? null) !== folder.id;
    return (source.item.parentFolderId ?? null) !== folder.id && !folderAndInside(source.item.id, folders).has(folder.id);
  };
  const dragProps = (source) => ({
    draggable: true,
    onDragStart: (event) => {
      dragged.current = source;
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', source.item.name);
      }
    },
    onDragEnd: () => { dragged.current = null; setDropTargetId(null); },
  });
  const dropProps = (folder) => ({
    onDragOver: (event) => {
      if (!canDropOn(folder)) return;
      event.preventDefault();
      if (dropTargetId !== folder.id) setDropTargetId(folder.id);
    },
    onDragLeave: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setDropTargetId(null);
    },
    onDrop: (event) => {
      event.preventDefault();
      const source = dragged.current;
      const allowed = canDropOn(folder);
      dragged.current = null;
      setDropTargetId(null);
      if (!allowed) return;
      if (source.kind === 'document') moveDocumentTo(source.item, folder.id);
      else moveFolderTo(source.item, folder.id);
    },
  });

  const stopPicking = () => { setPicking(false); setPickedIds([]); };
  const failureText = (verb, failed, total, error) => (total === 1
    ? `Could not ${verb} the document: ${error.message}`
    : `Could not ${verb} ${failed} of ${plural(total, 'file')}: ${error.message}`);

  const starPicked = async (picked) => {
    // Star them all, or unstar them all when every one is already starred.
    const starring = !picked.every((doc) => doc.isStarred);
    const targets = picked.filter((doc) => Boolean(doc.isStarred) !== starring);
    setActionError('');
    const { done, failed, error } = await eachOf(targets, (doc) => toggleStarDocument(doc.id));
    const ids = new Set(done.map((doc) => doc.id));
    setDocuments((previous) => previous.map((doc) => (ids.has(doc.id) ? { ...doc, isStarred: starring } : doc)));
    if (failed) setActionError(failureText(starring ? 'star' : 'unstar', failed, targets.length, error));
    else stopPicking();
  };

  const deletePicked = async (picked) => {
    setActionError('');
    const { done, failed, error } = await eachOf(picked, (doc) => deleteDocument(doc.id));
    const ids = new Set(done.map((doc) => doc.id));
    setDocuments((previous) => previous.filter((doc) => !ids.has(doc.id)));
    if (done.length) {
      notify(`Deleted ${plural(done.length, 'file')}.`, async () => {
        const results = await Promise.allSettled(done.map((doc) => restoreDocument(doc.id)));
        const back = done.flatMap((doc, index) => (results[index].status === 'fulfilled'
          ? [{ ...doc, folderId: results[index].value.folderId ?? null }] : []));
        const backIds = new Set(back.map((doc) => doc.id));
        setDocuments((previous) => [...back, ...previous.filter((doc) => !backIds.has(doc.id))]);
        const failure = results.find((result) => result.status === 'rejected');
        if (failure) setActionError(`Could not bring back ${done.length - back.length} of ${plural(done.length, 'file')}: ${failure.reason.message}`);
      });
    }
    if (failed) setActionError(failureText('delete', failed, picked.length, error));
    else stopPicking();
  };

  // Deleting a folder keeps what is inside: its documents and subfolders move
  // up into the folder that held it.
  const handleFolderDelete = async (folder) => {
    const parentId = folder.parentFolderId ?? null;
    const parentName = folders.find((item) => item.id === parentId)?.name || 'All documents';
    if (!(await confirm({ title: `Delete the folder “${folder.name}”?`, message: `Anything inside it moves to ${parentName}.`,
      confirmLabel: 'Delete folder' }))) return;
    try {
      setActionError('');
      await deleteFolder(folder.id);
      setFolders((previous) => previous.filter((item) => item.id !== folder.id)
        .map((item) => (item.parentFolderId === folder.id ? { ...item, parentFolderId: parentId } : item)));
      setDocuments((previous) => previous.map((doc) => (doc.folderId === folder.id ? { ...doc, folderId: parentId } : doc)));
      if (currentFolderId === folder.id) setCurrentFolderId(parentId);
    } catch (error) {
      setActionError(`Could not delete the folder: ${error.message}`);
    }
  };

  const handleCreateFolder = async (event) => {
    event.preventDefault();
    if (!folderName.trim()) {
      setActionError('Enter a folder name.');
      return;
    }
    setIsCreatingFolder(true);
    setActionError('');
    try {
      const folder = await createFolder({ name: folderName.trim(), parentFolderId: currentFolderId });
      setFolders((previous) => [...previous, folder]);
      setFolderName('');
      setIsFolderDialogOpen(false);
    } catch (error) {
      setActionError(`Could not create folder: ${error.message}`);
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const openFolder = (folderId) => {
    setFilter('all');
    setSearchQuery('');
    setCurrentFolderId(folderId);
  };

  const currentFolder = folders.find((folder) => folder.id === currentFolderId);
  const query = searchQuery.toLowerCase().trim();
  const matchesQuery = (name) => !query || name.toLowerCase().includes(query);
  const matchesFilter = (item, starred) => filter === 'all'
    || (filter === 'starred' && starred) || (filter === 'shared' && item.isOwner === false);
  // Searching or filtering looks across every folder; otherwise this shows the open folder.
  const isFiltering = filter !== 'all' || Boolean(query);
  const byStarThenName = (a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)) || a.name.localeCompare(b.name);
  const shownFolders = folders
    .filter((folder) => (isFiltering
      ? matchesFilter(folder, folder.isFavorite) && matchesQuery(folder.name)
      : folder.parentFolderId === currentFolderId))
    .sort(byStarThenName);
  // A document shows only where it was put: inside its folder, or on the main
  // list when it is in no folder. Searching, Starred and Shared with me look
  // in every folder, and label each document with its folder.
  const showsEveryDocument = isFiltering;
  const openFolderId = currentFolder ? currentFolder.id : null;
  const shownDocuments = sortDocuments(documents.filter((doc) => {
    if (isFiltering) return matchesFilter(doc, doc.isStarred) && (!query || documentMatches(doc, query));
    return (doc.folderId ?? null) === openFolderId;
  }), sort);
  // Picking several files: only your own can be changed together.
  const pickable = shownDocuments.filter((doc) => doc.isOwner !== false);
  const picked = pickable.filter((doc) => pickedIds.includes(doc.id));
  const filterCounts = {
    all: documents.length,
    starred: documents.filter((doc) => doc.isStarred).length + folders.filter((folder) => folder.isFavorite).length,
    shared: documents.filter((doc) => doc.isOwner === false).length + folders.filter((folder) => folder.isOwner === false).length,
  };

  const renderFolderCard = (folder) => {
    // Files count everything inside, subfolders included, as in Restaurants.
    const inside = folderAndInside(folder.id, folders);
    const files = documents.filter((doc) => inside.has(doc.folderId)).length;
    const subfolders = folders.filter((item) => item.parentFolderId === folder.id).length;
    const detail = [files && plural(files, 'file'), subfolders && plural(subfolders, 'folder')].filter(Boolean).join(' · ') || 'Empty';
    const isOwn = folder.isOwner !== false;
    return <FolderCard key={folder.id} folder={folder} onOpen={() => openFolder(folder.id)}
      detail={detail} isDropTarget={dropTargetId === folder.id}
      itemProps={{ ...(isOwn && dragProps({ kind: 'folder', item: folder })), ...dropProps(folder) }}>
      {isOwn && <>
        <StarFolderButton folder={folder} onToggle={handleFolderStar} />
        <FolderActionButton label={`Move folder ${folder.name}`} onClick={() => setMovingFolder(folder)}><MoveIcon /></FolderActionButton>
        <FolderActionButton label={`Share folder ${folder.name}`}
          onClick={() => setSharingTarget({ module: 'document_folder', item: folder, title: `Share ${folder.name}` })}><ShareIcon /></FolderActionButton>
        <FolderActionButton label={`Rename folder ${folder.name}`} onClick={() => setRenamingFolder(folder)}><EditIcon /></FolderActionButton>
        <FolderActionButton label={`Delete folder ${folder.name}`} danger onClick={() => handleFolderDelete(folder)}><TrashIcon /></FolderActionButton>
      </>}
    </FolderCard>;
  };

  const uploadButton = (label = 'Upload documents') => (
    <button type="button" className="doc-btn doc-btn-primary" onClick={() => setIsUploadDialogOpen(true)}>
      <UploadIcon /> {label}
    </button>
  );

  // What to say when the list is empty, depending on where the person is.
  const emptyState = () => {
    if (query) {
      return <EmptyState icon="⌕" color="slate" title={`Nothing matches “${searchQuery.trim()}”`}
        action={<button type="button" className="doc-btn doc-btn-secondary" onClick={() => setSearchQuery('')}>Clear search</button>}>
        Try another name, or look in All.
      </EmptyState>;
    }
    if (filter === 'starred') {
      return <EmptyState icon="★" color="amber" title="Nothing starred yet">
        Star the documents and folders you open most to find them here.
      </EmptyState>;
    }
    if (filter === 'shared') {
      return <EmptyState icon="↗" color="teal" title="Nothing shared with you yet">
        Documents and folders that family share with you show up here.
      </EmptyState>;
    }
    if (currentFolder) {
      return <EmptyState icon="📄" color="blue" title="This folder is empty" action={uploadButton('Upload here')}>
        Upload documents straight into {currentFolder.name}, or move existing ones here.
      </EmptyState>;
    }
    return <EmptyState icon="📄" color="blue" title="Keep important papers in one place" action={uploadButton()}>
      Passports, insurance, certificates, bills. Upload them once, sort them into folders, and share them with family when needed.
    </EmptyState>;
  };

  const actions = {
    onStar: handleDocumentStar,
    onDelete: handleDocumentDelete,
    onMove: (doc) => setMovingDocuments([doc]),
    onEdit: setEditingDocument,
    onShare: (doc) => setSharingTarget({ module: 'document', item: doc, title: `Share ${doc.name}` }),
    dragProps,
  };

  return (
    <section className="page-content doc-vault-container" aria-labelledby="documents-heading">
      <h1 id="documents-heading" className="visually-hidden">Documents Vault</h1>

      <nav className="section-tabs" aria-label="Show">
        {FILTERS.map((item) => (
          <button key={item.id} type="button" className={filter === item.id ? 'active' : ''}
            aria-pressed={filter === item.id} onClick={() => { setFilter(item.id); setCurrentFolderId(null); }}>
            <TabIcon icon={item.icon} color={item.color} />
            {item.label}
            {filterCounts[item.id] > 0 && <span className="section-tab-count">({filterCounts[item.id]})</span>}
          </button>
        ))}
      </nav>

      <ModuleToolbar
        searchLabel="Search documents and folders"
        searchPlaceholder="Search documents and folders…"
        query={searchQuery}
        onQueryChange={setSearchQuery}
      >
        <button type="button" className="doc-btn doc-btn-secondary" onClick={() => setIsFolderDialogOpen(true)}>
          <AddIcon /> New folder
        </button>
        {uploadButton()}
      </ModuleToolbar>

      {!isFiltering && currentFolder && (
        <FolderPath rootLabel="All documents" path={folderPath(currentFolder, folders)} onOpen={setCurrentFolderId} />
      )}

      {actionError && <p className="doc-upload-error" role="alert">{actionError}</p>}

      {isLoading ? <div className="doc-loading">Loading documents…</div> : <div className="doc-content">
        {!isFiltering && !currentFolder && <RecentlyOpened id="doc-recent-heading" ids={recentIds} items={documents}
          onOpen={openDocument} onClear={clearRecent} icon={(doc) => fileKind(doc).label} />}
        {shownFolders.length > 0 && <section className="doc-group" aria-labelledby="doc-folders-heading">
          <GroupHeader id="doc-folders-heading" title="Folders" count={shownFolders.length} />
          <ul className="folder-list">{shownFolders.map(renderFolderCard)}</ul>
        </section>}
        {shownDocuments.length > 0 && <section className="doc-group" aria-labelledby="doc-files-heading">
          <GroupHeader id="doc-files-heading" title="Files" count={shownDocuments.length}>
            <label className="doc-inline-select">Sort
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                {DOCUMENT_SORTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            {!picking && pickable.length > 0 && <button type="button" className="doc-btn doc-btn-secondary"
              onClick={() => setPicking(true)}>Select</button>}
            <ViewToggle viewMode={viewMode} onChange={setViewMode} />
          </GroupHeader>
          {picking && <SelectionBar count={picked.length} total={pickable.length} onDone={stopPicking}
            onSelectAll={() => setPickedIds(pickable.map((doc) => doc.id))}>
            <button type="button" className="doc-btn doc-btn-secondary" onClick={() => starPicked(picked)}>
              <StarIcon /> {picked.every((doc) => doc.isStarred) ? 'Unstar' : 'Star'}</button>
            <button type="button" className="doc-btn doc-btn-secondary" onClick={() => setMovingDocuments(picked)}>
              <MoveIcon /> Move</button>
            <button type="button" className="doc-btn doc-btn-secondary doc-btn-danger" onClick={() => deletePicked(picked)}>
              <TrashIcon /> Delete</button>
          </SelectionBar>}
          <DocumentLibrary documents={shownDocuments} folders={folders} showFolder={showsEveryDocument} viewMode={viewMode}
            onDocumentClick={openDocument} actions={actions} selection={{
              active: picking,
              isSelected: (doc) => pickedIds.includes(doc.id),
              toggle: (doc) => setPickedIds((ids) => (ids.includes(doc.id) ? ids.filter((id) => id !== doc.id) : [...ids, doc.id])),
            }} />
        </section>}
        {!shownFolders.length && !shownDocuments.length && emptyState()}
      </div>}

      {isUploadDialogOpen && <UploadDialog
        isOpen
        onClose={() => setIsUploadDialogOpen(false)}
        onUpload={handleCreateDocument}
        onOpenExisting={(id) => { setIsUploadDialogOpen(false); openExistingDocument(id); }}
        folders={folders}
        initialFolderId={isFiltering ? null : currentFolderId}
      />}
      {movingFolder && <MoveFolderDialog folder={movingFolder} folders={folders} onClose={() => setMovingFolder(null)}
        onMoved={(parentId) => {
          setFolders((previous) => previous.map((item) => item.id === movingFolder.id ? { ...item, parentFolderId: parentId } : item));
          setMovingFolder(null);
        }} />}
      {notice && <UndoToast key={notice.id} message={notice.message} onUndo={notice.onUndo} onDismiss={() => setNotice(null)} />}
      {movingDocuments && <MoveDialog documents={movingDocuments} folders={folders} onClose={() => setMovingDocuments(null)}
        onMoved={(folderId, ids) => {
          setDocuments((previous) => previous.map((doc) => (ids.includes(doc.id) ? { ...doc, folderId } : doc)));
        }}
        onDone={() => { setMovingDocuments(null); if (picking) stopPicking(); }} />}
      {editingDocument && <EditDocumentDialog document={editingDocument} onClose={() => setEditingDocument(null)}
        onSaved={(name, description) => {
          setDocuments((previous) => previous.map((doc) => doc.id === editingDocument.id ? { ...doc, name, description } : doc));
          setEditingDocument(null);
        }} />}
      {renamingFolder && <RenameFolderDialog folder={renamingFolder} onClose={() => setRenamingFolder(null)}
        onSaved={(name) => {
          setFolders((previous) => previous.map((item) => item.id === renamingFolder.id ? { ...item, name } : item));
          setRenamingFolder(null);
        }} />}
      {sharingTarget && <ShareDialog module={sharingTarget.module} itemType="item" item={sharingTarget.item}
        title={sharingTarget.title}
        privateText="Only you can see this."
        notice={sharingTarget.module === 'document_folder'
          ? 'People you share a folder with can open everything inside it, including subfolders.'
          : 'Download access is included with view access.'}
        onClose={() => { setSharingTarget(null); setReloadKey((key) => key + 1); }} />}
      {previewDocument && <DocumentPreview key={previewDocument.id} document={previewDocument} onClose={() => setPreviewDocument(null)}
        onOpenExisting={openExistingDocument}
        onReplaced={(updated) => {
          setPreviewDocument(updated);
          setDocuments((previous) => previous.map((doc) => doc.id === updated.id ? { ...doc, ...updated } : doc));
        }} />}
      {isFolderDialogOpen && (
        <FormDialog
          title={currentFolder ? `New folder in ${currentFolder.name}` : 'New folder'}
          isBusy={isCreatingFolder}
          onClose={() => setIsFolderDialogOpen(false)}
        >
          <form className="doc-folder-form" onSubmit={handleCreateFolder}>
            <label htmlFor="folder-name">Folder name</label>
            <input id="folder-name" className="doc-form-input" value={folderName}
              onChange={(event) => setFolderName(event.target.value)} maxLength={255}
              placeholder="e.g. Insurance" />
            <div className="doc-folder-form-actions">
              <button type="button" className="doc-btn doc-btn-secondary" onClick={() => setIsFolderDialogOpen(false)}>Cancel</button>
              <button className="doc-btn doc-btn-primary" disabled={isCreatingFolder} type="submit">
                {isCreatingFolder ? 'Creating…' : 'Create folder'}
              </button>
            </div>
          </form>
        </FormDialog>
      )}
      {confirmDialog}
    </section>
  );
}

// Moves one or more documents to another folder (or out of every folder).
// `onMoved(folderId, ids)` gets the ones that moved; `onDone` closes it once all did.
function MoveDialog({ documents, folders, onClose, onMoved, onDone }) {
  const [first] = documents;
  const one = documents.length === 1;
  const sameFolder = documents.every((doc) => (doc.folderId || null) === (first.folderId || null));
  const [folderId, setFolderId] = useState(sameFolder ? first.folderId || null : null);
  const [isMoving, setIsMoving] = useState(false);
  const [error, setError] = useState('');
  const what = one ? first.name : plural(documents.length, 'file');
  const toMove = documents.filter((doc) => (doc.folderId || null) !== folderId);

  async function move(event) {
    event.preventDefault();
    setIsMoving(true);
    setError('');
    const { done, failed, error: failure } = await eachOf(toMove, (doc) => updateDocument(doc.id, { folder_id: folderId }));
    onMoved(folderId, done.map((doc) => doc.id));
    if (!failed) {
      onDone();
      return;
    }
    setError(one ? `Could not move the document: ${failure.message}`
      : `Could not move ${failed} of ${plural(toMove.length, 'file')}: ${failure.message}`);
    setIsMoving(false);
  }

  return <FormDialog title={one ? `Move “${first.name}”` : `Move ${what}`} isBusy={isMoving} onClose={onClose}>
    <form className="doc-folder-form" onSubmit={move}>
      <label htmlFor="move-folder">Folder</label>
      <FolderSelect id="move-folder" value={folderId} folders={folders} choices={moveTargets(folders)} onChange={setFolderId}
        label={`Move ${what} to folder`} />
      {error && <p className="doc-upload-error" role="alert">{error}</p>}
      <div className="doc-folder-form-actions">
        <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose} disabled={isMoving}>Cancel</button>
        <button className="doc-btn doc-btn-primary" disabled={isMoving || !toMove.length} type="submit">
          {isMoving ? 'Moving…' : 'Move'}
        </button>
      </div>
    </form>
  </FormDialog>;
}

// Moves one of your folders into another of yours, or to the top level.
function MoveFolderDialog({ folder, folders, onClose, onMoved }) {
  const [parentId, setParentId] = useState(folder.parentFolderId ?? null);
  const [isMoving, setIsMoving] = useState(false);
  const [error, setError] = useState('');

  async function move(event) {
    event.preventDefault();
    setIsMoving(true);
    setError('');
    try {
      await updateFolder(folder.id, { parentFolderId: parentId });
      onMoved(parentId);
    } catch (failure) {
      setError(`Could not move the folder: ${failure.message}`);
      setIsMoving(false);
    }
  }

  return <FormDialog title={`Move “${folder.name}”`} isBusy={isMoving} onClose={onClose}>
    <form className="doc-folder-form" onSubmit={move}>
      <label htmlFor="move-folder-parent">Put it in</label>
      <FolderSelect id="move-folder-parent" value={parentId} folders={folders} choices={moveTargets(folders, folder)}
        onChange={setParentId} label={`Move folder ${folder.name} into`} noneLabel="All documents (top level)" />
      {error && <p className="doc-upload-error" role="alert">{error}</p>}
      <div className="doc-folder-form-actions">
        <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose} disabled={isMoving}>Cancel</button>
        <button className="doc-btn doc-btn-primary" disabled={isMoving || parentId === (folder.parentFolderId ?? null)} type="submit">
          {isMoving ? 'Moving…' : 'Move'}
        </button>
      </div>
    </form>
  </FormDialog>;
}

// Edits a document's name and notes (the file itself is replaced from its preview).
function EditDocumentDialog({ document, onClose, onSaved }) {
  const [name, setName] = useState(document.name);
  const [notes, setNotes] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getDocument(document.id)
      .then((details) => { if (active) setNotes(details.description || ''); })
      .catch((failure) => { if (active) setError(`Could not load the notes: ${failure.message}`); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [document.id]);

  async function save(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Enter a document name.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      await updateDocument(document.id, { name: name.trim(), description: notes.trim() });
      onSaved(name.trim(), notes.trim());
    } catch (failure) {
      setError(`Could not save the document: ${failure.message}`);
      setIsSaving(false);
    }
  }

  return <FormDialog title={`Edit “${document.name}”`} isBusy={isSaving} onClose={onClose}>
    <form className="doc-folder-form" onSubmit={save}>
      <label htmlFor="edit-document-name">Document name</label>
      <input id="edit-document-name" className="doc-form-input" value={name} maxLength={255}
        onChange={(event) => setName(event.target.value)} />
      <label htmlFor="edit-document-notes">Notes <span className="doc-form-hint">(optional)</span></label>
      <textarea id="edit-document-notes" className="doc-form-input" rows={3} value={notes} disabled={isLoading}
        onChange={(event) => setNotes(event.target.value)} />
      {error && <p className="doc-upload-error" role="alert">{error}</p>}
      <div className="doc-folder-form-actions">
        <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose} disabled={isSaving}>Cancel</button>
        <button className="doc-btn doc-btn-primary" disabled={isSaving || isLoading} type="submit">
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  </FormDialog>;
}

function RenameFolderDialog({ folder, onClose, onSaved }) {
  const [name, setName] = useState(folder.name);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Enter a folder name.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const result = await updateFolder(folder.id, { name: name.trim() });
      onSaved(result.name || name.trim());
    } catch (failure) {
      setError(`Could not rename the folder: ${failure.message}`);
      setIsSaving(false);
    }
  }

  return <FormDialog title={`Rename “${folder.name}”`} isBusy={isSaving} onClose={onClose}>
    <form className="doc-folder-form" onSubmit={save}>
      <label htmlFor="rename-folder-name">Folder name</label>
      <input id="rename-folder-name" className="doc-form-input" value={name} maxLength={255}
        onChange={(event) => setName(event.target.value)} />
      {error && <p className="doc-upload-error" role="alert">{error}</p>}
      <div className="doc-folder-form-actions">
        <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose} disabled={isSaving}>Cancel</button>
        <button className="doc-btn doc-btn-primary" disabled={isSaving} type="submit">{isSaving ? 'Saving…' : 'Rename'}</button>
      </div>
    </form>
  </FormDialog>;
}

