import { useCallback, useEffect, useRef, useState } from 'react';
import './DocumentsVault.css';
import './ModuleToolbar.css';
import { formatDate } from './dates';
import { AddIcon, DownloadIcon, DocumentIcon, OverviewIcon, TabIcon, UploadIcon, StarIcon, TrashIcon, ShareIcon } from './icons';
import {
  createDocument, createFolder, deleteDocument, downloadDocument, fetchDocuments, fetchFolders, toggleStarDocument, updateDocument, updateFolder,
} from './documentsApi';
import EmptyState from './EmptyState';
import FormDialog from './FormDialog';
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
function UploadDialog({ isOpen, onClose, onUpload, folders, initialFolderId }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [folderId, setFolderId] = useState(initialFolderId);
  const fileInputRef = useRef(null);

  const handleUpload = useCallback(async () => {
    if (!name.trim()) {
      setUploadError('Please enter a document name.');
      return;
    }
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setUploadError('Please select a file.');
      return;
    }

    setUploadError('');
    setIsUploading(true);
    try {
      await onUpload({
        name: name.trim(),
        description,
        file,
        folder_id: folderId,
      });
      setName('');
      setDescription('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onClose();
    } catch (error) {
      setUploadError(error.message || 'Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
    }
  }, [name, description, folderId, onUpload, onClose]);

  if (!isOpen) return null;

  return (
    <div className="doc-modal-overlay" onClick={onClose}>
      <div className="doc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="doc-modal-header">
          <h2>Upload Document</h2>
          <button type="button" className="doc-modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="doc-modal-body">
          <div className="doc-form-group">
            <label htmlFor="doc-name">Document Name *</label>
            <input
              id="doc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Passport"
              className="doc-form-input"
            />
          </div>
          <div className="doc-form-group">
            <label htmlFor="doc-description">Description</label>
            <textarea
              id="doc-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes about this document"
              className="doc-form-textarea"
              rows="3"
            />
          </div>
          <div className="doc-form-group">
            <label htmlFor="doc-folder">Folder</label>
            <FolderSelect id="doc-folder" value={folderId} folders={folders} onChange={setFolderId} label="Folder" />
          </div>
          <div className="doc-form-group">
            <label htmlFor="doc-file">Select File *</label>
            <input
              id="doc-file"
              ref={fileInputRef}
              type="file"
              className="doc-form-input"
              accept=".pdf,.jpg,.jpeg,.png,.heic,.doc,.docx,.xls,.xlsx"
              onChange={() => setUploadError('')}
            />
            <p className="doc-form-hint">PDF, JPG, PNG, HEIC, DOC, XLS (max 100 MB)</p>
          </div>
          {uploadError && <p className="doc-upload-error" role="alert">{uploadError}</p>}
        </div>
        <div className="doc-modal-footer">
          <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose} disabled={isUploading}>
            Cancel
          </button>
          <button type="button" className="doc-btn doc-btn-primary" onClick={handleUpload} disabled={isUploading}>
            <UploadIcon /> {isUploading ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </div>
    </div>
  );
}

function DocumentPreview({ document, onClose }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const canPreview = ['application/pdf', 'image/jpeg', 'image/png'].includes(document.mimeType);

  useEffect(() => {
    let active = true;
    let objectUrl;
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
  }, [document.id]);

  const filename = `${document.name}${document.documentType && !document.name.toLowerCase().endsWith(`.${document.documentType}`) ? `.${document.documentType}` : ''}`;
  return (
    <div className="doc-modal-overlay" onClick={onClose}>
      <div className="doc-modal doc-preview-modal" role="dialog" aria-modal="true" aria-label={`Preview ${document.name}`} onClick={(event) => event.stopPropagation()}>
        <div className="doc-modal-header">
          <h2>{document.name}</h2>
          <button type="button" className="doc-modal-close" aria-label="Close preview" onClick={onClose}>✕</button>
        </div>
        <div className="doc-modal-body">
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
          <button type="button" className="doc-btn doc-btn-secondary" onClick={onClose}>Close</button>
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

  const handleCreateDocument = useCallback(async (data) => {
    const result = await createDocument(data);
    setDocuments((prev) => [{
      ...result,
      isStarred: false,
    }, ...prev]);
  }, []);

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
      {previewDocument && <DocumentPreview document={previewDocument} onClose={() => setPreviewDocument(null)} />}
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
