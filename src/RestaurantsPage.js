// Restaurants: the family's restaurant journal on its own page, organised in
// folders (such as "NC", with folders inside, such as "Raleigh") that each
// person shares as they choose, and filtered by tags (such as "coffee").
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './TravelExperiences.css';
import FormDialog from './FormDialog';
import UndoToast from './UndoToast';
import ShareDialog from './Sharing';
import { ConfirmDialog } from './MedicalDialogs';
import { ActionIconButton, AddIcon, DocumentIcon, FolderIcon, RestaurantIcon, ShareIcon, TabIcon } from './icons';
import EmptyState from './EmptyState';
import GroupHeader from './GroupHeader';
import RestaurantJournal, { RestaurantDetail } from './RestaurantJournal';
import { AddVisitDialog, RestaurantDialog } from './RestaurantDialogs';
import { DialogActions, SelectField, TextField } from './TravelFields';
import { travelApi } from './travelApi';
import { knownCompanions, plural } from './travelFormat';
import {
  ALL_FOLDERS, UNFILED, fileableFolders, folderAndInside, folderLabel, folderPath, foldersIn, parentOf, restaurantTags,
  restaurantsIn, restaurantsUnder, useRestaurantFolders,
} from './restaurantFolders';

// Names a new folder, or renames one. A new folder goes inside `parent` (an
// open folder you made) or, with none, at the top level.
function FolderNameDialog({ folder, parent, openFolder, onSaved, onClose }) {
  const [name, setName] = useState(folder?.name || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = folder
        ? await travelApi.renameRestaurantFolder(folder.id, name)
        : await travelApi.createRestaurantFolder(name, parent?.id ?? null);
      onSaved(saved, folder ? `Renamed the folder to “${saved.name}”.` : `Created the “${saved.name}” folder.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  let description = 'Only you see it until you share it. Use one per place, such as “NC”.';
  if (parent) description = `It goes inside ${parent.name}, and people who see ${parent.name} see it too.`;
  else if (openFolder) description = `Only ${openFolder.ownerName || 'the person who made it'} can add folders inside ${openFolder.name}, so this one goes at the top level. Only you see it until you share it.`;
  return <FormDialog title={folder ? `Rename ${folder.name}` : parent ? `New folder in ${parent.name}` : 'New restaurant folder'}
    onClose={onClose} isBusy={busy} description={folder ? '' : description}>
    <form className="tx-form" onSubmit={submit}>
      <TextField label="Folder name" value={name} onChange={setName} required maxLength={80} wide placeholder={parent ? "" : "NC"} />
      <DialogActions busy={busy} onCancel={onClose} submitLabel={folder ? 'Rename' : 'Create folder'} error={error} />
    </form>
  </FormDialog>;
}

// Moves one of your folders into another of yours, or to the top level.
function MoveFolderDialog({ folder, folders, onSaved, onClose }) {
  const inside = folderAndInside(folders, folder.id);
  const options = folders.filter((item) => item.isOwner && !inside.has(item.id))
    .map((item) => [String(item.id), folderLabel(item, folders)]);
  const [parentId, setParentId] = useState(String(parentOf(folder, folders) ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = await travelApi.moveRestaurantFolder(folder.id, parentId ? Number(parentId) : null);
      const parent = folders.find((item) => item.id === saved.parentFolderId);
      onSaved(saved, parent ? `Moved “${folder.name}” into ${parent.name}.` : `Moved “${folder.name}” to the top level.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <FormDialog title={`Move ${folder.name}`} onClose={onClose} isBusy={busy}
    description="Its restaurants and the folders inside it go with it. People who see the folder you move it into see it too.">
    <form className="tx-form" onSubmit={submit}>
      <SelectField label="Put it in" value={parentId} onChange={setParentId} options={options} placeholder="Top level (no folder)" wide />
      <DialogActions busy={busy} onCancel={onClose} submitLabel="Move" error={error} />
    </form>
  </FormDialog>;
}

// Files a restaurant in one of the folders you can add to, or takes it out.
function MoveRestaurantDialog({ restaurant, folders, onSaved, onClose }) {
  const [folderId, setFolderId] = useState(String(restaurant.folderId ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = await travelApi.updateRestaurant(restaurant.id, { folderId: folderId ? Number(folderId) : null });
      const folder = folders.find((item) => item.id === saved.folderId);
      onSaved(folder ? `Moved “${restaurant.name}” to ${folderLabel(folder, folders)}.` : `Took “${restaurant.name}” out of its folder.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <FormDialog title={`Move ${restaurant.name}`} onClose={onClose} isBusy={busy}>
    <form className="tx-form" onSubmit={submit}>
      <SelectField label="Folder" value={folderId} onChange={setFolderId} placeholder="Not in a folder" wide
        options={fileableFolders(folders).map((item) => [String(item.id), folderLabel(item, folders)])} />
      <DialogActions busy={busy} onCancel={onClose} submitLabel="Move" error={error} />
    </form>
  </FormDialog>;
}

// Who sees a folder, for the line above its restaurants.
function folderSharing(folder) {
  if (folder.isOwner === false) {
    return `shared by ${folder.ownerName || 'a family member'}${folder.access === 'view' ? ' (view only)' : ''}`;
  }
  return folder.shareCount ? `shared with ${plural(folder.shareCount, 'person', 'people')}` : 'only you';
}

// A folder's count includes the restaurants in the folders inside it.
function FolderTab({ folder, restaurants, folders, selected, onSelect, icon, color }) {
  const active = selected === folder.id;
  const count = folders ? restaurantsUnder(restaurants, folders, folder.id).length : restaurantsIn(restaurants, folder.id).length;
  return <button type="button" className={active ? 'active' : ''} aria-pressed={active} onClick={() => onSelect(folder.id)}>
    <TabIcon icon={icon} color={color} />
    {folderLabel(folder)}
    {' '}<span className="tx-help">({count})</span>
  </button>;
}

// The fixed views ("All restaurants", "Not in a folder") as the page's tabs.
function ViewTabs({ restaurants, selected, onSelect }) {
  const tabProps = { restaurants, selected, onSelect };
  return <nav className="section-tabs" aria-label="Restaurant views">
    <FolderTab folder={{ id: ALL_FOLDERS, name: 'All restaurants' }} icon={RestaurantIcon} color="orange" {...tabProps} />
    <FolderTab folder={{ id: UNFILED, name: 'Not in a folder' }} icon={DocumentIcon} color="slate" {...tabProps} />
  </nav>;
}

function FolderTabs({ label, folders, tabProps }) {
  return folders.map((item) => <FolderTab key={item.id} folder={item} {...tabProps}
    icon={item.isOwner === false ? ShareIcon : FolderIcon} color={item.isOwner === false ? 'teal' : 'amber'} />);
}

// The folders you can open, under a "Folders" heading as in Documents: the
// open folder beside the others at its level, then the folders inside it.
// Inside another folder, the path to it comes first. The open folder's
// sharing and its share, rename and delete buttons sit on the heading's right.
function FolderGroup({ folders, restaurants, selected, onSelect, folder, folderActions }) {
  const tabProps = { restaurants, folders, selected, onSelect };
  const folderRow = useRef(null);
  // The row scrolls sideways when there are many folders: keep the open one
  // (such as a folder just created, added at the end) in view.
  useEffect(() => {
    folderRow.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selected, folders]);
  const level = folder ? parentOf(folder, folders) : null;
  const beside = foldersIn(folders, level);
  const inside = folder ? foldersIn(folders, folder.id) : [];
  const path = folder ? folderPath(folder, folders) : [];
  if (!beside.length) return null;
  return <section className="rf-folder-group" aria-labelledby="rf-folders-heading">
    <GroupHeader id="rf-folders-heading" title="Folders" count={beside.length}>{folder && folderActions}</GroupHeader>
    {path.length > 1 && <nav className="rf-folder-path" aria-label="Folder path">
      <button type="button" onClick={() => onSelect(ALL_FOLDERS)}>All restaurants</button>
      {path.map((item) => <span key={item.id}>
        <span aria-hidden="true">›</span>
        {item.id === folder.id ? <span aria-current="page">{item.name}</span>
          : <button type="button" onClick={() => onSelect(item.id)}>{item.name}</button>}
      </span>)}
    </nav>}
    <nav ref={folderRow} className="section-tabs section-subtabs rf-folder-tabs" aria-label="Restaurant folders">
      <FolderTabs folders={beside} tabProps={tabProps} />
    </nav>
    {inside.length > 0 && <nav className="section-tabs section-subtabs rf-folder-tabs rf-folder-inside"
      aria-label={`Folders in ${folder.name}`}>
      <span className="tx-help">In {folder.name}:</span>
      <FolderTabs folders={inside} tabProps={tabProps} />
    </nav>}
  </section>;
}

function TagFilter({ tags, selected, onSelect }) {
  if (!tags.length) return null;
  return <div className="tx-matches" role="group" aria-label="Filter by tag">
    <span className="tx-help">Tags:</span>
    {tags.map(({ tag, count }) => {
      const active = selected.toLowerCase() === tag.toLowerCase();
      return <button type="button" key={tag} className={`tx-chip tx-chip-button${active ? ' tx-chip-on' : ''}`}
        aria-pressed={active} onClick={() => onSelect(active ? '' : tag)}>#{tag} <span className="tx-help">{count}</span></button>;
    })}
    {selected && <button type="button" className="tx-link-button" onClick={() => onSelect('')}>Clear tag</button>}
  </div>;
}

export default function RestaurantsPage({ onOpenTrip }) {
  const [restaurants, setRestaurants] = useState([]);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const { folders, error: folderError, reload: reloadFolders } = useRestaurantFolders();
  const [folderId, setFolderId] = useState(ALL_FOLDERS);
  const [tag, setTag] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState(null);

  const notify = useCallback((message, onUndo) => setNotice({ id: Date.now(), message, onUndo }), []);

  const load = useCallback(async () => {
    try {
      const [restaurantRows, tripRows] = await Promise.all([travelApi.restaurants(), travelApi.trips()]);
      setRestaurants(restaurantRows);
      setTrips(tripRows);
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // A deleted folder (here or by family) falls back to every restaurant.
  const folder = folders.find((item) => item.id === folderId);
  const selected = folder || folderId === UNFILED ? folderId : ALL_FOLDERS;
  // A folder shows its restaurants and those in the folders inside it.
  const inFolder = useMemo(() => (folder ? restaurantsUnder(restaurants, folders, folder.id)
    : restaurantsIn(restaurants, selected)), [restaurants, folders, folder, selected]);
  const tags = useMemo(() => restaurantTags(inFolder), [inFolder]);
  const shown = useMemo(() => restaurantsIn(inFolder, ALL_FOLDERS, tag), [inFolder, tag]);
  const companions = useMemo(() => knownCompanions(trips), [trips]);
  const presetFolderId = folder ? folder.id : undefined;

  function selectFolder(id) {
    setFolderId(id);
    setTag('');
    setDetailId(null);
  }

  function saved(record, message) {
    setDialog(null);
    notify(message);
    load();
    if (record?.id) setDetailId(record.id);
  }

  function folderSaved(record, message) {
    setDialog(null);
    notify(message);
    reloadFolders();
    setFolderId(record.id);
  }

  async function toggleFavorite(restaurant) {
    try {
      await travelApi.updateRestaurant(restaurant.id, { isFavorite: !restaurant.isFavorite });
      load();
    } catch (error) {
      notify(error.message);
    }
  }

  function deleted(restaurant) {
    setDetailId(null);
    load();
    notify(`Deleted “${restaurant.name}”.`, async () => {
      try {
        await travelApi.restoreRestaurant(restaurant.id);
        load();
        setDetailId(restaurant.id);
      } catch (error) {
        notify(error.message);
      }
    });
  }

  const emptyState = selected !== ALL_FOLDERS ? <EmptyState icon="📁" color="orange"
    title={folder ? `Nothing in ${folder.name} yet` : 'Every restaurant is in a folder'}
    action={folder && <button type="button" className="primary-button" onClick={() => setDialog({ type: 'visit' })}>
      <AddIcon />Add a restaurant to {folder.name}</button>}>
    {folder ? 'Restaurants you add while this folder is open are saved in it. You can also move one here from its Edit details.'
      : 'Restaurants without a folder show up here.'}
  </EmptyState> : null;

  return <section className="page-content travel-page" aria-labelledby="restaurants-heading">
    <h1 id="restaurants-heading" className="visually-hidden">Restaurants</h1>
    <ViewTabs restaurants={restaurants} selected={selected} onSelect={selectFolder} />
    {folderError && <p className="error-message" role="alert">Could not load restaurant folders. {folderError}
      <button type="button" className="retry-button" onClick={reloadFolders}>Retry</button></p>}
    {loadError && <p className="error-message" role="alert">Could not load your restaurants. {loadError}
      <button type="button" className="retry-button" onClick={load}>Retry</button></p>}

    {detailId ? <RestaurantDetail key={detailId} restaurantId={detailId} restaurants={restaurants} trips={trips}
      companions={companions} backLabel={folder ? folder.name : 'Restaurants'} onBack={() => setDetailId(null)}
      onChanged={load} onDeleted={deleted} onOpenTrip={onOpenTrip} notify={notify} />
      : <>
        <RestaurantJournal restaurants={shown} tagFilter={<TagFilter tags={tags} selected={tag} onSelect={setTag} />}
          folderGroup={<FolderGroup folders={folders} restaurants={restaurants} selected={selected} onSelect={selectFolder}
            folder={folder} folderActions={folder && <>
              <span className="tx-help">{plural(inFolder.length, 'restaurant')} in {folder.name} · {folderSharing(folder)}</span>
              {folder.canManage && <>
                <ActionIconButton action="move" label={`Move ${folder.name}`} onClick={() => setDialog({ type: 'moveFolder', folder })} />
                <ActionIconButton action="share" label={`Share ${folder.name}`} onClick={() => setDialog({ type: 'shareFolder', folder })} />
                <ActionIconButton action="edit" label={`Rename ${folder.name}`} onClick={() => setDialog({ type: 'folder', folder })} />
                <ActionIconButton action="delete" label={`Delete ${folder.name}`} onClick={() => setDialog({ type: 'deleteFolder', folder })} />
              </>}
            </>} />}
          isLoading={loading} onOpen={setDetailId} emptyState={emptyState}
          onAdd={(restaurant) => setDialog({ type: 'visit', restaurant })}
          onAddWishlist={() => setDialog({ type: 'restaurantWish' })}
          onNewFolder={() => setDialog({ type: 'newFolder' })}
          onMove={(restaurant) => setDialog({ type: 'moveRestaurant', restaurant })}
          onSearchAll={selected !== ALL_FOLDERS ? () => selectFolder(ALL_FOLDERS) : undefined}
          onToggleFavorite={toggleFavorite} onTagClick={setTag} />
      </>}

    {dialog?.type === 'visit' && <AddVisitDialog restaurants={restaurants} trips={trips} companions={companions}
      presetRestaurant={dialog.restaurant} presetFolderId={presetFolderId} onSaved={saved} onClose={() => setDialog(null)} />}
    {dialog?.type === 'restaurantWish' && <RestaurantDialog wishlist restaurants={restaurants} presetFolderId={presetFolderId}
      onSaved={(record, message) => saved(null, message)} onClose={() => setDialog(null)} />}
    {dialog?.type === 'folder' && <FolderNameDialog folder={dialog.folder} onSaved={folderSaved} onClose={() => setDialog(null)} />}
    {dialog?.type === 'moveFolder' && <MoveFolderDialog folder={dialog.folder} folders={folders}
      onSaved={(record, message) => { setDialog(null); notify(message); reloadFolders(); }} onClose={() => setDialog(null)} />}
    {dialog?.type === 'moveRestaurant' && <MoveRestaurantDialog restaurant={dialog.restaurant} folders={folders}
      onSaved={(message) => { setDialog(null); notify(message); load(); }} onClose={() => setDialog(null)} />}
    {dialog?.type === 'newFolder' && <FolderNameDialog parent={folder?.canManage ? folder : null} openFolder={folder}
      onSaved={folderSaved} onClose={() => setDialog(null)} />}
    {dialog?.type === 'shareFolder' && <ShareDialog module="restaurant_folder" itemType="item" item={dialog.folder}
      title={`Share ${dialog.folder.name}`} privateText="Only you can see this folder."
      notice="People you share a folder with see every restaurant in it. With edit access they can change them and add their own."
      onClose={() => { setDialog(null); reloadFolders(); load(); }} />}
    {dialog?.type === 'deleteFolder' && <ConfirmDialog title={`Delete the ${dialog.folder.name} folder?`} confirmLabel="Delete folder" danger
      onClose={() => setDialog(null)} onConfirm={async () => {
        await travelApi.deleteRestaurantFolder(dialog.folder.id);
        setDialog(null);
        selectFolder(ALL_FOLDERS);
        reloadFolders();
        load();
        notify(`Deleted the “${dialog.folder.name}” folder.`);
      }}>
      <p>The restaurants in it are kept and move to “Not in a folder”. Trips linked to it lose the link, and people
        you shared the folder with no longer see its restaurants.</p>
      {foldersIn(folders, dialog.folder.id).length > 0 && <p>The folders inside it are kept and move
        {' '}{parentOf(dialog.folder, folders) ? `into ${folders.find((item) => item.id === parentOf(dialog.folder, folders)).name}` : 'to the top level'}.</p>}
    </ConfirmDialog>}

    {notice && <UndoToast key={notice.id} message={notice.message} onUndo={notice.onUndo} onDismiss={() => setNotice(null)} />}
  </section>;
}
