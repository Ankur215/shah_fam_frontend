// Restaurants: the family's restaurant journal on its own page, organised in
// folders (such as "NC", with folders inside, such as "Raleigh") that each
// person shares as they choose, and filtered by tags (such as "coffee").
import { useCallback, useEffect, useMemo, useState } from 'react';
import './TravelExperiences.css';
import FormDialog from './FormDialog';
import UndoToast from './UndoToast';
import RecentlyOpened, { useRecentlyOpened } from './RecentlyOpened';
import ShareDialog from './Sharing';
import ConfirmDialog from './ConfirmDialog';
import {
  ActionIconButton, AddIcon, DocumentIcon, EditIcon, MoveIcon, RestaurantIcon, ShareIcon, StarIcon, TabIcon, TrashIcon,
} from './icons';
import FolderCard, { FolderActionButton, FolderPath, StarFolderButton } from './FolderCard';
import EmptyState from './EmptyState';
import GroupHeader from './GroupHeader';
import RestaurantJournal, { RestaurantDetail } from './RestaurantJournal';
import { AddVisitDialog, RestaurantDialog } from './RestaurantDialogs';
import { DialogActions, SelectField, TextField } from './TravelFields';
import { travelApi } from './travelApi';
import { knownCompanions, plural } from './travelFormat';
import {
  ALL_FOLDERS, STARRED, UNFILED, fileableFolders, folderAndInside, folderLabel, folderPath, foldersIn, parentOf, restaurantTags,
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
// Moves one restaurant, or several picked at once, into a folder (or out of one).
function MoveRestaurantDialog({ restaurants, folders, onSaved, onClose }) {
  const [first] = restaurants;
  const one = restaurants.length === 1;
  const shared = restaurants.every((item) => (item.folderId ?? null) === (first.folderId ?? null));
  const [folderId, setFolderId] = useState(shared ? String(first.folderId ?? '') : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const target = folderId ? Number(folderId) : null;
    if (one) {
      try {
        const saved = await travelApi.updateRestaurant(first.id, { folderId: target });
        const folder = folders.find((item) => item.id === saved.folderId);
        onSaved(folder ? `Moved “${first.name}” to ${folderLabel(folder, folders)}.` : `Took “${first.name}” out of its folder.`);
      } catch (err) {
        setError(err.message);
        setBusy(false);
      }
      return;
    }
    const results = await Promise.allSettled(restaurants.map((item) => travelApi.updateRestaurant(item.id, { folderId: target })));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) {
      const failed = results.filter((result) => result.status === 'rejected').length;
      setError(`Could not move ${failed} of ${plural(restaurants.length, 'restaurant')}: ${failure.reason.message}`);
      setBusy(false);
      onSaved(null);
      return;
    }
    const folder = folders.find((item) => item.id === target);
    onSaved(folder ? `Moved ${plural(restaurants.length, 'restaurant')} to ${folderLabel(folder, folders)}.`
      : `Took ${plural(restaurants.length, 'restaurant')} out of their folders.`);
  }
  return <FormDialog title={one ? `Move ${first.name}` : `Move ${plural(restaurants.length, 'restaurant')}`} onClose={onClose} isBusy={busy}>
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

// One of the page's view tabs (All restaurants, Starred, Not in a folder) with its count.
function FolderTab({ folder, restaurants, selected, onSelect, icon, color, count: fixedCount }) {
  const active = selected === folder.id;
  const count = fixedCount ?? restaurantsIn(restaurants, folder.id).length;
  return <button type="button" className={active ? 'active' : ''} aria-pressed={active} onClick={() => onSelect(folder.id)}>
    <TabIcon icon={icon} color={color} />
    {folderLabel(folder)}
    {' '}<span className="tx-help">({count})</span>
  </button>;
}

// The fixed views ("All restaurants", "Not in a folder") as the page's tabs.
function ViewTabs({ restaurants, starredFolders, selected, onSelect }) {
  const tabProps = { restaurants, selected, onSelect };
  return <nav className="section-tabs" aria-label="Restaurant views">
    <FolderTab folder={{ id: ALL_FOLDERS, name: 'All restaurants' }} icon={RestaurantIcon} color="orange" {...tabProps} />
    {/* Starred counts starred restaurants and starred folders, as in Documents. */}
    <FolderTab folder={{ id: STARRED, name: 'Starred' }} icon={StarIcon} color="amber" {...tabProps}
      count={restaurantsIn(restaurants, STARRED).length + starredFolders.length} />
    <FolderTab folder={{ id: UNFILED, name: 'Not in a folder' }} icon={DocumentIcon} color="slate" {...tabProps} />
  </nav>;
}

// Starred folders first, then A–Z, as in Documents.
const byStarThenName = (a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)) || a.name.localeCompare(b.name);

// What a folder card says is inside: "3 restaurants · 2 folders".
function folderDetail(item, folders, restaurants) {
  const count = restaurantsUnder(restaurants, folders, item.id).length;
  const inside = foldersIn(folders, item.id).length;
  return [count && plural(count, 'restaurant'), inside && plural(inside, 'folder')].filter(Boolean).join(' · ') || 'Empty';
}

// Folders as cards, as in Documents: the top-level folders, or the folders
// inside the open one (with the path to it above, and its sharing and
// buttons beside the path). On the Starred tab, `only` (your starred
// folders) are the cards. `cardActions(folder)` gives each card's buttons.
function FolderGroup({ folders, restaurants, onSelect, folder, folderActions, only, cardActions }) {
  const shown = [...(only || foldersIn(folders, folder ? folder.id : null))].sort(byStarThenName);
  return <>
    {folder && <div className="rf-folder-bar">
      <FolderPath rootLabel="All restaurants" path={folderPath(folder, folders)} onOpen={(id) => onSelect(id ?? ALL_FOLDERS)} />
      <div className="rf-folder-bar-actions">{folderActions}</div>
    </div>}
    {shown.length > 0 && <section className="rf-folder-group" aria-labelledby="rf-folders-heading">
      <GroupHeader id="rf-folders-heading" count={shown.length}
        title={only ? 'Starred folders' : folder ? `Folders in ${folder.name}` : 'Folders'} />
      <ul className="folder-list" aria-label="Restaurant folders">
        {shown.map((item) => {
          const detail = folderDetail(item, folders, restaurants);
          return <FolderCard key={item.id} folder={item} detail={detail} label={`${folderLabel(item)}, ${detail}`}
            onOpen={() => onSelect(item.id)}>{cardActions(item)}</FolderCard>;
        })}
      </ul>
    </section>}
  </>;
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
    {selected && <button type="button" className="link-button" onClick={() => onSelect('')}>Clear tag</button>}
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
  const [recentIds, rememberOpened, clearRecent] = useRecentlyOpened('restaurants.recent');
  const openRestaurant = useCallback((id) => {
    rememberOpened(id);
    setDetailId(id);
  }, [rememberOpened]);

  const notify = useCallback((message, onUndo) => setNotice({ id: Date.now(), message, onUndo }), []);

  // isCurrent is false once the page closed, so a late answer is ignored.
  const load = useCallback(async (isCurrent = () => true) => {
    try {
      const [restaurantRows, tripRows] = await Promise.all([travelApi.restaurants(), travelApi.trips()]);
      if (!isCurrent()) return;
      setRestaurants(restaurantRows);
      setTrips(tripRows);
      setLoadError('');
    } catch (error) {
      if (isCurrent()) setLoadError(error.message);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, []);
  useEffect(() => {
    let isActive = true;
    load(() => isActive);
    return () => { isActive = false; };
  }, [load]);

  // A deleted folder (here or by family) falls back to every restaurant.
  const folder = folders.find((item) => item.id === folderId);
  const selected = folder || folderId === UNFILED || folderId === STARRED ? folderId : ALL_FOLDERS;
  // A folder shows its restaurants and those in the folders inside it.
  const inFolder = useMemo(() => (folder ? restaurantsUnder(restaurants, folders, folder.id)
    : restaurantsIn(restaurants, selected)), [restaurants, folders, folder, selected]);
  const tags = useMemo(() => restaurantTags(inFolder), [inFolder]);
  const shown = useMemo(() => restaurantsIn(inFolder, ALL_FOLDERS, tag), [inFolder, tag]);
  const companions = useMemo(() => knownCompanions(trips), [trips]);
  const presetFolderId = folder ? folder.id : undefined;
  const starredFolders = useMemo(() => folders.filter((item) => item.isFavorite), [folders]);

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

  async function toggleFolderStar(item) {
    try {
      await travelApi.starRestaurantFolder(item.id, !item.isFavorite);
      reloadFolders();
    } catch (error) {
      notify(error.message);
    }
  }

  async function toggleFavorite(restaurant) {
    try {
      await travelApi.updateRestaurant(restaurant.id, { isFavorite: !restaurant.isFavorite });
      load();
    } catch (error) {
      notify(error.message);
    }
  }

  // Picking several restaurants: each action returns true when every one worked.
  async function eachRestaurant(list, action, verb) {
    const results = await Promise.allSettled(list.map(action));
    const failures = results.filter((result) => result.status === 'rejected');
    load();
    if (failures.length) notify(`Could not ${verb} ${failures.length} of ${plural(list.length, 'restaurant')}: ${failures[0].reason.message}`);
    return { ok: !failures.length, done: list.filter((_item, index) => results[index].status === 'fulfilled') };
  }

  async function starPicked(list) {
    const starring = !list.every((item) => item.isFavorite);
    const targets = list.filter((item) => Boolean(item.isFavorite) !== starring);
    const { ok } = await eachRestaurant(targets, (item) => travelApi.updateRestaurant(item.id, { isFavorite: starring }),
      starring ? 'star' : 'unstar');
    return ok;
  }

  async function deletePicked(list) {
    const { ok, done } = await eachRestaurant(list, (item) => travelApi.deleteRestaurant(item.id), 'delete');
    if (done.length) {
      notify(`Deleted ${plural(done.length, 'restaurant')}.`, () => eachRestaurant(done,
        (item) => travelApi.restoreRestaurant(item.id), 'bring back'));
    }
    return ok;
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

  const emptyState = selected === STARRED ? <EmptyState icon="★" color="amber" title="No starred restaurants yet">
    Tap the ★ on a restaurant to star it, and it shows up here.</EmptyState>
    : selected !== ALL_FOLDERS ? <EmptyState icon="📁" color="orange"
    title={folder ? `Nothing in ${folder.name} yet` : 'Every restaurant is in a folder'}
    action={folder && <button type="button" className="primary-button" onClick={() => setDialog({ type: 'visit' })}>
      <AddIcon />Add a restaurant to {folder.name}</button>}>
    {folder ? 'Restaurants you add while this folder is open are saved in it. You can also move one here from its Edit details.'
      : 'Restaurants without a folder show up here.'}
  </EmptyState> : null;

  return <section className="page-content travel-page" aria-labelledby="restaurants-heading">
    <h1 id="restaurants-heading" className="visually-hidden">Restaurants</h1>
    <ViewTabs restaurants={restaurants} starredFolders={starredFolders} selected={selected} onSelect={selectFolder} />
    {folderError && <p className="error-message" role="alert">Could not load restaurant folders. {folderError}
      <button type="button" className="retry-button" onClick={() => reloadFolders()}>Retry</button></p>}
    {loadError && <p className="error-message" role="alert">Could not load your restaurants. {loadError}
      <button type="button" className="retry-button" onClick={() => load()}>Retry</button></p>}

    {detailId ? <RestaurantDetail key={detailId} restaurantId={detailId} restaurants={restaurants} trips={trips}
      companions={companions} backLabel={folder ? folder.name : 'Restaurants'} onBack={() => setDetailId(null)}
      onChanged={() => load()} onDeleted={deleted} onOpenTrip={onOpenTrip} notify={notify} />
      : <>
        <RestaurantJournal restaurants={shown} tagFilter={<TagFilter tags={tags} selected={tag} onSelect={setTag} />}
          folderGroup={<>
            {selected === ALL_FOLDERS && !tag && <RecentlyOpened id="rf-recent-heading" ids={recentIds} items={restaurants}
              onOpen={(item) => openRestaurant(item.id)} onClear={clearRecent} icon={() => '🍽'} />}
            <FolderGroup folders={folders} restaurants={restaurants} onSelect={selectFolder}
            only={selected === STARRED ? starredFolders : undefined}
            cardActions={(item) => item.canManage && <>
              <StarFolderButton folder={item} onToggle={toggleFolderStar} />
              <FolderActionButton label={`Move folder ${item.name}`} onClick={() => setDialog({ type: 'moveFolder', folder: item })}><MoveIcon /></FolderActionButton>
              <FolderActionButton label={`Share folder ${item.name}`} onClick={() => setDialog({ type: 'shareFolder', folder: item })}><ShareIcon /></FolderActionButton>
              <FolderActionButton label={`Rename folder ${item.name}`} onClick={() => setDialog({ type: 'folder', folder: item })}><EditIcon /></FolderActionButton>
              <FolderActionButton label={`Delete folder ${item.name}`} danger onClick={() => setDialog({ type: 'deleteFolder', folder: item })}><TrashIcon /></FolderActionButton>
            </>}
            folder={folder} folderActions={folder && <>
              <span className="tx-help">{plural(inFolder.length, 'restaurant')} in {folder.name} · {folderSharing(folder)}</span>
              {folder.canManage && <>
                <ActionIconButton action="star" label={`${folder.isFavorite ? 'Unstar' : 'Star'} ${folder.name}`}
                  aria-pressed={Boolean(folder.isFavorite)} className={folder.isFavorite ? 'rf-starred' : ''}
                  onClick={() => toggleFolderStar(folder)} />
                <ActionIconButton action="move" label={`Move ${folder.name}`} onClick={() => setDialog({ type: 'moveFolder', folder })} />
                <ActionIconButton action="share" label={`Share ${folder.name}`} onClick={() => setDialog({ type: 'shareFolder', folder })} />
                <ActionIconButton action="edit" label={`Rename ${folder.name}`} onClick={() => setDialog({ type: 'folder', folder })} />
                <ActionIconButton action="delete" label={`Delete ${folder.name}`} onClick={() => setDialog({ type: 'deleteFolder', folder })} />
              </>}
            </>} /></>}
          isLoading={loading} onOpen={openRestaurant} emptyState={emptyState}
          onAdd={(restaurant) => setDialog({ type: 'visit', restaurant })}
          onAddWishlist={() => setDialog({ type: 'restaurantWish' })}
          onNewFolder={() => setDialog({ type: 'newFolder' })}
          onMove={(restaurant) => setDialog({ type: 'moveRestaurant', restaurants: [restaurant] })}
          onBulkStar={starPicked} onBulkDelete={deletePicked}
          onBulkMove={(list, done) => setDialog({ type: 'moveRestaurant', restaurants: list, onDone: done })}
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
    {dialog?.type === 'moveRestaurant' && <MoveRestaurantDialog restaurants={dialog.restaurants} folders={folders}
      onSaved={(message) => {
        load();
        if (!message) return; // Some could not move: the dialog stays open with the reason.
        setDialog(null);
        notify(message);
        dialog.onDone?.();
      }} onClose={() => setDialog(null)} />}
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
