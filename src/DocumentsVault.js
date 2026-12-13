import { useCallback, useEffect, useRef, useState } from 'react';
import './DocumentsVault.css';
import './ModuleToolbar.css';
import { formatDate } from './dates';
import {
  AddIcon, DocumentIcon, DownloadIcon, EditIcon, FolderIcon, GridIcon, ListIcon, MoveIcon, ShareIcon, StarIcon, TabIcon, TrashIcon,
  UploadIcon,
} from './icons';
import {
  createDocument, createFolder, deleteDocument, deleteFolder, downloadDocument, fetchDocuments, fetchFolders, getDocument, replaceDocumentFile, toggleStarDocument, updateDocument, updateFolder,
} from './documentsApi';
import EmptyState from './EmptyState';
import FileDropzone from './FileDropzone';
import FormDialog from './FormDialog';
import { fileRules, formatFileSize, isCancelled, nameFromFile } from './uploads';
import ModuleToolbar from './ModuleToolbar';
import ShareDialog from './Sharing';

// People see these on anything shared: "Shared" for the owner, "Shared by X" for everyone else.
function SharedTag({ item }) {
  if (item.isOwner === false) {
    return <span className="doc-shared-tag">Shared by {item.ownerName}{item.access === 'view' ? ' · view only' : ''}</span>;
  }
  return item.shareCount > 0 ? <span className="doc-shared-tag">Shared</span> : null;
}

// The tabs above the library. "All" lists every document; the others narrow it.
const FILTERS = [
  { id: 'all', label: 'All', icon: DocumentIcon, color: 'brown' },
  { id: 'starred', label: 'Starred', icon: StarIcon, color: 'amber' },
  { id: 'shared', label: 'Shared with me', icon: ShareIcon, color: 'teal' },
];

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

function FolderSelect({ id, value, folders, onChange, label }) {
  return (
    <select id={id} className="doc-form-input" aria-label={label}
      value={value || ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">No folder</option>
      {folders.map((folder) => <option key={folder.id} value={folder.id}>{folderLabel(folder, folders)}</option>)}
    </select>
  );
}

// The buttons for a document its owner can change: star, share, move, delete.
function DocumentActions({ doc, onStar, onEdit, onShare, onMove, onDelete }) {
  const editButton = <button type="button" className="doc-action-btn" onClick={() => onEdit(doc)} title="Edit details"
    aria-label={`Edit ${doc.name}`}>
    <EditIcon />
  </button>;
  // Someone it is shared with can edit its details with edit access; only the owner can do the rest.
  if (doc.isOwner === false) return doc.access === 'edit' ? <div className="doc-actions">{editButton}</div> : null;
  return <div className="doc-actions">
    <button type="button" className={`doc-action-btn${doc.isStarred ? ' doc-starred' : ''}`}
      onClick={() => onStar(doc.id)} title={doc.isStarred ? 'Unstar' : 'Star'}
      aria-label={`${doc.isStarred ? 'Unstar' : 'Star'} ${doc.name}`} aria-pressed={Boolean(doc.isStarred)}>
      <StarIcon />
    </button>
    {editButton}
    <button type="button" className="doc-action-btn" onClick={() => onShare(doc)} title="Share" aria-label={`Share ${doc.name}`}>
      <ShareIcon />
    </button>
    <button type="button" className="doc-action-btn" onClick={() => onMove(doc)} title="Move to folder" aria-label={`Move ${doc.name}`}>
      <MoveIcon />
    </button>
    <button type="button" className="doc-action-btn doc-action-danger" onClick={() => onDelete(doc)} title="Delete"
      aria-label={`Delete ${doc.name}`}>
      <TrashIcon />
    </button>
  </div>;
}

// The files in the open folder (or matching the search or filter), as a list
// or as cards.
function DocumentLibrary({ documents, folders, showFolder, viewMode, onDocumentClick, actions }) {
  const folderName = (doc) => {
    if (!showFolder || !doc.folderId) return '';
    const folder = folders.find((item) => item.id === doc.folderId);
    return folder ? folderLabel(folder, folders) : '';
  };

  if (viewMode === 'grid') {
    return <ul className="doc-grid-view" aria-label="Files">
      {documents.map((doc) => (
        <li key={doc.id} className="doc-card">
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
        </li>
      ))}
    </ul>;
  }

  return <ul className="doc-list-view" aria-label="Files">
    {documents.map((doc) => (
      <li key={doc.id} className="doc-list-item">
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
      </li>
    ))}
  </ul>;
}

function ViewToggle({ viewMode, onChange }) {
  return <div className="doc-view-controls" role="group" aria-label="Layout">
    <button type="button" className={`doc-view-btn${viewMode === 'list' ? ' active' : ''}`} aria-pressed={viewMode === 'list'}
      onClick={() => onChange('list')} title="List" aria-label="List view"><ListIcon /></button>
    <button type="button" className={`doc-view-btn${viewMode === 'grid' ? ' active' : ''}`} aria-pressed={viewMode === 'grid'}
      onClick={() => onChange('grid')} title="Cards" aria-label="Card view"><GridIcon /></button>
  </div>;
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
  const [movingDocument, setMovingDocument] = useState(null);
  const [editingDocument, setEditingDocument] = useState(null);
  const [renamingFolder, setRenamingFolder] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState('list');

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

  const handleDocumentDelete = useCallback(async (doc) => {
    if (!window.confirm(`Delete “${doc.name}”? This cannot be undone.`)) return;
    try {
      setActionError('');
      await deleteDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (error) {
      setActionError(`Could not delete the document: ${error.message}`);
    }
  }, []);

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

  // Deleting a folder keeps what is inside: its documents and subfolders move
  // up into the folder that held it.
  const handleFolderDelete = async (folder) => {
    const parentId = folder.parentFolderId ?? null;
    const parentName = folders.find((item) => item.id === parentId)?.name || 'All documents';
    if (!window.confirm(`Delete the folder “${folder.name}”? Anything inside it moves to ${parentName}.`)) return;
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
  // "All" with no folder open lists every document, each labelled with its folder.
  const showsEveryDocument = isFiltering || !currentFolder;
  const shownDocuments = documents.filter((doc) => {
    if (isFiltering) return matchesFilter(doc, doc.isStarred) && matchesQuery(doc.name);
    return showsEveryDocument || doc.folderId === currentFolderId;
  });
  const filterCounts = {
    all: documents.length,
    starred: documents.filter((doc) => doc.isStarred).length + folders.filter((folder) => folder.isFavorite).length,
    shared: documents.filter((doc) => doc.isOwner === false).length + folders.filter((folder) => folder.isOwner === false).length,
  };

  const renderFolderCard = (folder) => {
    const count = documents.filter((doc) => doc.folderId === folder.id).length
      + folders.filter((item) => item.parentFolderId === folder.id).length;
    return (
      <li className="doc-folder-item" key={folder.id}>
        <button type="button" className="doc-folder-open" aria-label={folder.name} onClick={() => openFolder(folder.id)}>
          <span className="doc-folder-icon" aria-hidden="true"><FolderIcon /></span>
          <span className="doc-folder-card-text">
            <strong>{folder.name}</strong>
            <span>{count ? `${count} ${count === 1 ? 'item' : 'items'}` : 'Empty'}</span>
          </span>
        </button>
        <SharedTag item={folder} />
        {folder.isOwner !== false && <div className="doc-actions">
          <button type="button"
            className={`doc-action-btn${folder.isFavorite ? ' doc-starred' : ''}`}
            title={folder.isFavorite ? 'Unstar folder' : 'Star folder'}
            aria-label={`${folder.isFavorite ? 'Unstar' : 'Star'} folder ${folder.name}`}
            onClick={() => handleFolderStar(folder)}>
            <StarIcon />
          </button>
          <button type="button" className="doc-action-btn"
            title="Share folder" aria-label={`Share folder ${folder.name}`}
            onClick={() => setSharingTarget({ module: 'document_folder', item: folder, title: `Share ${folder.name}` })}>
            <ShareIcon />
          </button>
          <button type="button" className="doc-action-btn" title="Rename folder" aria-label={`Rename folder ${folder.name}`}
            onClick={() => setRenamingFolder(folder)}>
            <EditIcon />
          </button>
          <button type="button" className="doc-action-btn doc-action-danger" title="Delete folder"
            aria-label={`Delete folder ${folder.name}`} onClick={() => handleFolderDelete(folder)}>
            <TrashIcon />
          </button>
        </div>}
      </li>
    );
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
    onMove: setMovingDocument,
    onEdit: setEditingDocument,
    onShare: (doc) => setSharingTarget({ module: 'document', item: doc, title: `Share ${doc.name}` }),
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
        <nav className="doc-folder-breadcrumbs" aria-label="Folder path">
          <button type="button" onClick={() => setCurrentFolderId(null)}>All documents</button>
          {folderPath(currentFolder, folders).map((folder) => (
            <span className="doc-folder-crumb" key={folder.id}>
              <span aria-hidden="true">›</span>
              {folder.id === currentFolderId
                ? <span aria-current="page">{folder.name}</span>
                : <button type="button" onClick={() => setCurrentFolderId(folder.id)}>{folder.name}</button>}
            </span>
          ))}
        </nav>
      )}

      {actionError && <p className="doc-upload-error" role="alert">{actionError}</p>}

      {isLoading ? <div className="doc-loading">Loading documents…</div> : <div className="doc-content">
        {shownFolders.length > 0 && <section className="doc-group" aria-labelledby="doc-folders-heading">
          <h2 id="doc-folders-heading" className="doc-group-heading">Folders <span>{shownFolders.length}</span></h2>
          <ul className="doc-folder-list">{shownFolders.map(renderFolderCard)}</ul>
        </section>}
        {shownDocuments.length > 0 && <section className="doc-group" aria-labelledby="doc-files-heading">
          <div className="doc-group-header">
            <h2 id="doc-files-heading" className="doc-group-heading">Files <span>{shownDocuments.length}</span></h2>
            <ViewToggle viewMode={viewMode} onChange={setViewMode} />
          </div>
          <DocumentLibrary documents={shownDocuments} folders={folders} showFolder={showsEveryDocument} viewMode={viewMode}
            onDocumentClick={setPreviewDocument} actions={actions} />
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
      {movingDocument && <MoveDialog document={movingDocument} folders={folders} onClose={() => setMovingDocument(null)}
        onMoved={(folderId) => {
          setDocuments((previous) => previous.map((doc) => doc.id === movingDocument.id ? { ...doc, folderId } : doc));
          setMovingDocument(null);
        }} />}
      {editingDocument && <EditDocumentDialog document={editingDocument} onClose={() => setEditingDocument(null)}
        onSaved={(name) => {
          setDocuments((previous) => previous.map((doc) => doc.id === editingDocument.id ? { ...doc, name } : doc));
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
    </section>
  );
}

// Moves one document to another folder (or out of every folder).
function MoveDialog({ document, folders, onClose, onMoved }) {
  const [folderId, setFolderId] = useState(document.folderId || null);
  const [isMoving, setIsMoving] = useState(false);
  const [error, setError] = useState('');

  async function move(event) {
    event.preventDefault();
    setIsMoving(true);
    setError('');
    try {
      await updateDocument(document.id, { folder_id: folderId });
      onMoved(folderId);
    } catch (failure) {
      setError(`Could not move the document: ${failure.message}`);
      setIsMoving(false);
    }
  }

  return <FormDialog title={`Move “${document.name}”`} isBusy={isMoving} onClose={onClose}>
    <form className="doc-folder-form" onSubmit={move}>
      <label htmlFor="move-folder">Folder</label>
      <FolderSelect id="move-folder" value={folderId} folders={folders} onChange={setFolderId}
        label={`Move ${document.name} to folder`} />
      {error && <p className="doc-upload-error" role="alert">{error}</p>}
      <div className="doc-folder-form-actions">
        <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose} disabled={isMoving}>Cancel</button>
        <button className="doc-btn doc-btn-primary" disabled={isMoving || folderId === (document.folderId || null)} type="submit">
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
      onSaved(name.trim());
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

