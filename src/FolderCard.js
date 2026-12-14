// A folder as a card (icon, name, what is inside, who it is shared with, and
// its buttons), and the path to an open folder. Documents and Restaurants
// both use them, so folders look and work the same in both.
import './FolderCards.css';
import { FolderIcon, StarIcon } from './icons';

// "Shared" on something you shared; "Shared by Asha" on something shared with you.
export function SharedTag({ item }) {
  if (item.isOwner === false) {
    return <span className="doc-shared-tag">Shared by {item.ownerName}{item.access === 'view' ? ' · view only' : ''}</span>;
  }
  return item.shareCount > 0 ? <span className="doc-shared-tag">Shared</span> : null;
}

// A small icon button on a card. `starred` fills the star and keeps it shown.
export function FolderActionButton({ label, onClick, danger, starred, children }) {
  return <button type="button" className={`doc-action-btn${danger ? ' doc-action-danger' : ''}${starred ? ' doc-starred' : ''}`}
    title={label} aria-label={label} onClick={onClick} {...(starred !== undefined && { 'aria-pressed': starred })}>
    {children}
  </button>;
}

export function StarFolderButton({ folder, onToggle }) {
  return <FolderActionButton label={`${folder.isFavorite ? 'Unstar' : 'Star'} folder ${folder.name}`}
    starred={Boolean(folder.isFavorite)} onClick={() => onToggle(folder)}><StarIcon /></FolderActionButton>;
}

// `label` names the open button for screen readers; `detail` says what is inside.
// `itemProps` go on the card itself, e.g. to drag it or drop things on it, and
// `isDropTarget` highlights it while something is dragged over it.
export default function FolderCard({ folder, label, detail, onOpen, itemProps, isDropTarget = false, children }) {
  return <li className={`doc-folder-item${isDropTarget ? ' doc-drop-target' : ''}`} {...itemProps}>
    <button type="button" className="doc-folder-open" aria-label={label || folder.name} onClick={onOpen}>
      <span className="doc-folder-icon" aria-hidden="true"><FolderIcon /></span>
      {/* The shared tag sits under the name, so it never squeezes it on narrow cards. */}
      <span className="doc-folder-card-text">
        <strong>{folder.name}</strong>
        <span>{detail}</span>
        <SharedTag item={folder} />
      </span>
    </button>
    {children && <div className="doc-actions">{children}</div>}
  </li>;
}

// "All documents › Home › Bills": each folder above the open one is a link.
export function FolderPath({ rootLabel, path, onOpen }) {
  return <nav className="doc-folder-breadcrumbs" aria-label="Folder path">
    <button type="button" onClick={() => onOpen(null)}>{rootLabel}</button>
    {path.map((folder, index) => <span className="doc-folder-crumb" key={folder.id}>
      <span aria-hidden="true">›</span>
      {index === path.length - 1
        ? <span aria-current="page">{folder.name}</span>
        : <button type="button" onClick={() => onOpen(folder.id)}>{folder.name}</button>}
    </span>)}
  </nav>;
}
