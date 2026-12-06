import { useCallback, useEffect, useRef, useState } from 'react';
import './DocumentsVault.css';
import './ModuleToolbar.css';
import { formatDate } from './dates';
import { AddIcon, DownloadIcon, DocumentIcon, OverviewIcon, TabIcon, UploadIcon, StarIcon, TrashIcon, ShareIcon } from './icons';
import {
  createDocument, createFolder, deleteDocument, downloadDocument, fetchDocuments, fetchFolders, getDocument, replaceDocumentFile, toggleStarDocument, updateDocument, updateFolder,
} from './documentsApi';
import EmptyState from './EmptyState';
import FileDropzone from './FileDropzone';
import FormDialog from './FormDialog';
import { fileRules, isCancelled, nameFromFile } from './uploads';
import ModuleToolbar from './ModuleToolbar';
import ShareDialog from './Sharing';

// People see these on anything shared: "Shared" for the owner, "Shared by X" for everyone else.
function SharedTag({ item }) {
  if (item.isOwner === false) {
    return <span className="doc-shared-tag">Shared by {item.ownerName}{item.access === 'view' ? ' · view only' : ''}</span>;
  }
  return item.shareCount > 0 ? <span className="doc-shared-tag">Shared</span> : null;
}

const TABS = [
  { id: 'dashboard', label: 'Overview', icon: OverviewIcon, color: 'teal' },
  { id: 'documents', label: 'Documents', icon: DocumentIcon, color: 'blue' },
];

// Summary card component
function SummaryCard({ icon, color, label, value, onClick }) {
  return (
    <button type="button" role="listitem" className="doc-summary-card" onClick={onClick}>
      <span className={`doc-card-icon icon-badge icon-badge-${color}`} aria-hidden="true">{icon}</span>
      <span className="doc-card-text">
        <span className="doc-card-label">{label}</span>
        <strong className="doc-card-value">{value || 0}</strong>
      </span>
    </button>
  );
}

function formatDocumentDate(value) {
  return value ? formatDate(value.slice(0, 10)) : '—';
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

// Dashboard view
function Dashboard({ onViewChange, stats }) {
  return (
    <div className="doc-dashboard">
      <div className="doc-summary-cards" role="list" aria-label="Summary">
        <SummaryCard icon="★" color="amber" label="Starred" value={stats?.starred || 0}
          onClick={() => onViewChange('starred')} />
      </div>
    </div>
  );
}

// Document library view
function DocumentLibrary({
  documents, isLoading, onSearch, searchQuery, onDocumentClick,
  onDocumentDelete, onDocumentStar, onMove, onShare, folders, emptyMessage,
}) {
  const [viewMode, setViewMode] = useState('list'); // 'list' or 'grid'

  if (isLoading) {
    return <div className="doc-loading">Loading documents...</div>;
  }

  if (!documents || documents.length === 0) {
    return (
      <>
        {searchQuery && <button type="button" className="doc-btn doc-btn-secondary"
          onClick={() => onSearch('')}>Clear search</button>}
        <EmptyState icon="📄" color="blue" title={searchQuery ? 'No matching documents' : 'No documents yet'}>
          {searchQuery ? 'Try another search.' : emptyMessage || 'Start by uploading your first document.'}
        </EmptyState>
      </>
    );
  }

  return (
    <div className="doc-library">
      <div className="doc-library-toolbar">
        <span className="doc-library-count">{documents.length} {documents.length === 1 ? 'document' : 'documents'}</span>
        <div className="doc-view-controls">
          <button
            type="button"
            className={`doc-view-btn ${viewMode === 'list' ? 'active' : ''}`}
            onClick={() => setViewMode('list')}
            title="List view"
            aria-label="Switch to list view"
          >
            ☰
          </button>
          <button
            type="button"
            className={`doc-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
            onClick={() => setViewMode('grid')}
            title="Grid view"
            aria-label="Switch to grid view"
          >
            ⊞
          </button>
        </div>
      </div>

      {viewMode === 'list' && (
        <div className="doc-list-view">
          <div className="doc-list-header">
            <div className="doc-col-name">Name</div>
            <div className="doc-col-date">Uploaded</div>
            <div className="doc-col-folder">Folder</div>
            <div className="doc-col-actions" aria-hidden="true" />
          </div>
          {documents.map((doc) => (
            <div key={doc.id} className="doc-list-item">
              <div className="doc-col-name">
                <DocumentIcon className="doc-item-icon" />
                <button type="button" className="doc-item-name doc-link" onClick={() => onDocumentClick(doc)}>
                  {doc.name}
                </button>
                <SharedTag item={doc} />
              </div>
              <div className="doc-col-date">{formatDocumentDate(doc.createdAt)}</div>
              <div className="doc-col-folder">
                {doc.isOwner !== false && <FolderSelect value={doc.folderId} folders={folders}
                  label={`Move ${doc.name} to folder`} onChange={(folderId) => onMove(doc.id, folderId)} />}
              </div>
              <div className="doc-col-actions">
                {doc.isOwner !== false && <>
                  <button type="button" className="doc-action-btn" onClick={() => onShare(doc)}
                    title="Share" aria-label={`Share ${doc.name}`}>
                    <ShareIcon />
                  </button>
                  <button
                    type="button"
                    className={`doc-action-btn${doc.isStarred ? ' doc-starred' : ''}`}
                    onClick={() => onDocumentStar(doc.id)}
                    title={doc.isStarred ? 'Unstar' : 'Star'}
                    aria-label={doc.isStarred ? 'Unstar document' : 'Star document'}
                  >
                    <StarIcon />
                  </button>
                  <button
                    type="button"
                    className="doc-action-btn"
                    onClick={() => onDocumentDelete(doc.id)}
                    title="Delete"
                    aria-label="Delete document"
                  >
                    <TrashIcon />
                  </button>
                </>}
              </div>
            </div>
          ))}
        </div>
      )}

      {viewMode === 'grid' && (
        <div className="doc-grid-view">
          {documents.map((doc) => (
            <div key={doc.id} className="doc-card">
              <div className="doc-card-header">
                <div className="doc-card-icon-large">
                  <DocumentIcon />
                </div>
                {doc.isOwner !== false && <button
                  type="button"
                  className={`doc-card-star-btn${doc.isStarred ? ' doc-starred' : ''}`}
                  onClick={() => onDocumentStar(doc.id)}
                  title={doc.isStarred ? 'Unstar' : 'Star'}
                >
                  <StarIcon />
                </button>}
              </div>
              <div className="doc-card-body">
                <button type="button" className="doc-card-title doc-link"
                  onClick={() => onDocumentClick(doc)} title={doc.name}>
                  {doc.name}
                </button>
                <p className="doc-card-meta">{formatDocumentDate(doc.createdAt)} <SharedTag item={doc} /></p>
              </div>
              {doc.isOwner !== false && <div className="doc-card-footer">
                <FolderSelect value={doc.folderId} folders={folders}
                  label={`Move ${doc.name} to folder`} onChange={(folderId) => onMove(doc.id, folderId)} />
                <button type="button" className="doc-card-delete-btn" onClick={() => onShare(doc)}
                  title="Share" aria-label={`Share ${doc.name}`}>
                  <ShareIcon />
                </button>
                <button
                  type="button"
                  className="doc-card-delete-btn"
                  onClick={() => onDocumentDelete(doc.id)}
                  title="Delete"
                >
                  <TrashIcon />
                </button>
              </div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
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
          <h2 id="doc-upload-title">Upload Documents</h2>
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
            <label htmlFor="doc-name">Document Name *</label>
            <input
              id="doc-name"
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); setNameEdited(true); }}
              placeholder="e.g., Passport"
              className="doc-form-input"
              disabled={isUploading}
            />
          </div> : <p className="doc-form-hint">Each document is named after its file. You can rename them afterwards.</p>}
          <div className="doc-form-group">
            <label htmlFor="doc-description">Description</label>
            <textarea
              id="doc-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={files.length > 1 ? 'Optional notes, added to every document' : 'Optional notes about this document'}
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
          <h2>{document.name}{document.version > 1 && <span className="doc-version-tag">Version {document.version}</span>}</h2>
          <button type="button" className="doc-modal-close" aria-label="Close preview" onClick={onClose} disabled={Boolean(progress)}>✕</button>
        </div>
        <div className="doc-modal-body">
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
  const [currentTab, setCurrentTab] = useState('dashboard');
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
  const [reloadKey, setReloadKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);

  // A result chosen in "Search everything" opens Documents filtered to it.
  useEffect(() => {
    if (!searchRequest) return;
    setSearchQuery(searchRequest.query || '');
    setStarredOnly(false);
    setCurrentTab('documents');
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

  const handleDocumentDelete = useCallback(async (docId) => {
    if (!window.confirm('Are you sure you want to delete this document?')) return;

    try {
      await deleteDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
    } catch (error) {
      console.error('Failed to delete document:', error);
      setActionError('Could not delete the document.');
    }
  }, []);

  const handleDocumentStar = useCallback(async (docId) => {
    try {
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

  const handleMove = useCallback(async (docId, folderId) => {
    try {
      setActionError('');
      await updateDocument(docId, { folder_id: folderId });
      setDocuments((previous) => previous.map((doc) => doc.id === docId ? { ...doc, folderId } : doc));
    } catch (error) {
      setActionError(`Could not move document: ${error.message}`);
    }
  }, []);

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

  const currentFolder = folders.find((folder) => folder.id === currentFolderId);
  const childFolders = folders.filter((folder) => folder.parentFolderId === currentFolderId);
  const visibleFolders = [...childFolders].sort((a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)));
  // 'starred' is Documents narrowed to starred files and folders
  const openView = (view) => {
    setStarredOnly(view === 'starred');
    setCurrentTab(view === 'starred' ? 'documents' : view);
  };
  const starredFolders = folders.filter((folder) => folder.isFavorite);
  const stats = {
    starred: documents.filter((doc) => doc.isStarred).length + starredFolders.length,
  };
  const matchesQuery = (name) => !searchQuery.trim() || name.toLowerCase().includes(searchQuery.toLowerCase().trim());
  const matchesSearch = (doc) => (!starredOnly || doc.isStarred) && matchesQuery(doc.name);
  const renderFolderCard = (folder) => {
    const count = documents.filter((doc) => doc.folderId === folder.id).length;
    return (
      <div className="doc-folder-item" key={folder.id}>
        <button type="button" className="doc-folder-open" aria-label={folder.name}
          onClick={() => { setStarredOnly(false); setCurrentTab('documents'); setCurrentFolderId(folder.id); }}>
          <span className="doc-folder-icon" aria-hidden="true">📁</span>
          <span className="doc-folder-card-text">
            <strong>{folder.name}</strong>
            <span>{count} {count === 1 ? 'document' : 'documents'} <SharedTag item={folder} /></span>
          </span>
        </button>
        {folder.isOwner !== false && <>
          <button type="button" className="doc-action-btn"
            title="Share folder" aria-label={`Share folder ${folder.name}`}
            onClick={() => setSharingTarget({ module: 'document_folder', item: folder, title: `Share ${folder.name}` })}>
            <ShareIcon />
          </button>
          <button type="button"
            className={`doc-action-btn${folder.isFavorite ? ' doc-starred' : ''}`}
            title={folder.isFavorite ? 'Unstar folder' : 'Star folder'}
            aria-label={`${folder.isFavorite ? 'Unstar' : 'Star'} folder ${folder.name}`}
            onClick={() => handleFolderStar(folder)}>
            <StarIcon />
          </button>
        </>}
      </div>
    );
  };
  const isFiltering = starredOnly || Boolean(searchQuery.trim());
  // Searching or filtering looks across every folder; otherwise this shows the open folder.
  const shownFolders = starredOnly ? starredFolders.filter((f) => matchesQuery(f.name)) : isFiltering ? folders.filter((f) => matchesQuery(f.name)) : visibleFolders;
  const shownDocuments = documents.filter((doc) => matchesSearch(doc) && (isFiltering || doc.folderId === currentFolderId));
  const libraryProps = {
    isLoading, folders, onSearch: setSearchQuery, searchQuery, onDocumentClick: setPreviewDocument,
    onDocumentDelete: handleDocumentDelete, onDocumentStar: handleDocumentStar, onMove: handleMove,
    onShare: (doc) => setSharingTarget({ module: 'document', item: doc, title: `Share ${doc.name}` }),
  };

  return (
    <section className="page-content doc-vault-container" aria-labelledby="documents-heading">
      <h1 id="documents-heading" className="visually-hidden">Documents Vault</h1>
      <nav className="section-tabs doc-section-tabs" aria-label="Documents sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={currentTab === tab.id ? 'active' : ''}
            aria-pressed={currentTab === tab.id}
            onClick={() => openView(tab.id)}
          >
            <TabIcon icon={tab.icon} glyph={tab.glyph} color={tab.color} />
            {tab.label}
          </button>
        ))}
      </nav>

      <ModuleToolbar
        searchLabel="Search documents and folders"
        searchPlaceholder="Search documents…"
        query={searchQuery}
        onQueryChange={(value) => { setSearchQuery(value); if (value.trim() && currentTab === 'dashboard') setCurrentTab('documents'); }}
      >
        <button type="button" className="doc-btn doc-btn-secondary" onClick={() => setIsFolderDialogOpen(true)}>
          <AddIcon /> New folder
        </button>
        <button type="button" className="doc-btn doc-btn-primary" onClick={() => setIsUploadDialogOpen(true)}>
          <UploadIcon /> Upload Document
        </button>
      </ModuleToolbar>

      {actionError && <p className="doc-upload-error" role="alert">{actionError}</p>}
      <div className="doc-content">
        {currentTab === 'dashboard' && (
          <Dashboard onViewChange={openView} stats={stats} />
        )}
        {currentTab === 'documents' && (
          <div className="doc-folders-view">
            {starredOnly && (
              <button type="button" className="doc-btn doc-btn-secondary doc-filter-chip" onClick={() => setStarredOnly(false)}>
                ★ Starred files & folders ×
              </button>
            )}
            {!isFiltering && (
              <nav className="doc-folder-breadcrumbs" aria-label="Folder path">
                <button type="button" onClick={() => setCurrentFolderId(null)}>All documents</button>
                {currentFolder && folderPath(currentFolder, folders).map((folder) => (
                  <span className="doc-folder-crumb" key={folder.id}>
                    <span aria-hidden="true">/</span>
                    {folder.id === currentFolderId
                      ? <span aria-current="page">{folder.name}</span>
                      : <button type="button" onClick={() => setCurrentFolderId(folder.id)}>{folder.name}</button>}
                  </span>
                ))}
              </nav>
            )}
            {!isLoading && shownFolders.length > 0 && (
              <div className="doc-folder-list">{shownFolders.map(renderFolderCard)}</div>
            )}
            <DocumentLibrary {...libraryProps}
              documents={shownDocuments}
              emptyMessage={isFiltering ? undefined : currentFolder ? 'No documents in this folder yet.'
                : shownFolders.length ? 'No documents outside folders. Use “Upload Document” to add one.' : undefined} />
          </div>
        )}
      </div>

      {isUploadDialogOpen && <UploadDialog
        isOpen
        onClose={() => setIsUploadDialogOpen(false)}
        onUpload={handleCreateDocument}
        onOpenExisting={(id) => { setIsUploadDialogOpen(false); openExistingDocument(id); }}
        folders={folders}
        initialFolderId={currentTab === 'documents' && !isFiltering ? currentFolderId : null}
      />}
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
            <label htmlFor="folder-name">New folder name</label>
            <input id="folder-name" className="doc-form-input" value={folderName}
              onChange={(event) => setFolderName(event.target.value)} maxLength={255}
              placeholder="Enter a folder name" />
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
