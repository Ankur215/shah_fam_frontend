// The restaurant journal: a filterable list of restaurants, and one
// restaurant's page with its full visit history.
import { useCallback, useEffect, useMemo, useState } from 'react';
import EmptyState from './EmptyState';
import GroupHeader from './GroupHeader';
import ModuleToolbar from './ModuleToolbar';
import ViewToggle from './ViewToggle';
import SelectionBar, { SelectBox } from './SelectionBar';
import ShareDialog from './Sharing';
import ConfirmDialog from './ConfirmDialog';
import { ActionIconButton, AddIcon, FilterIcon } from './icons';
import { AddVisitDialog, EditVisitDialog, RestaurantDialog } from './RestaurantDialogs';
import { StarDisplay } from './TravelFields';
import { Gallery, PhotoUploadButton, Thumb, uploadSummary } from './TravelPhotos';
import { travelApi } from './travelApi';
import { SkeletonCards, SkeletonDetail } from './TravelSkeleton';
import usePersistentState from './persistentState';
import { folderPath, tagsOf, useRestaurantFolders } from './restaurantFolders';
import {
  PRICE_LABELS, RATING_PARTS, RESTAURANT_SORTS as SORTS, filterRestaurants, locationText, mapsLink, money, plural, shortDate, sortItems,
  uniqueValues,
} from './travelFormat';

const EMPTY_FILTERS = {
  query: '', city: '', state: '', country: '', cuisine: '', price: '', minRating: '',
  favorites: false, vegetarian: false, from: '', to: '',
};

function FavoriteButton({ item, onToggle, noun }) {
  if (item.access !== 'edit') return item.isFavorite ? <span className="tx-fav tx-fav-on" aria-label="Favorite">★</span> : null;
  return <button type="button" className={`tx-fav${item.isFavorite ? ' tx-fav-on' : ''}`} aria-pressed={item.isFavorite}
    aria-label={item.isFavorite ? `Remove ${item.name} from favorite ${noun}s` : `Mark ${item.name} as a favorite ${noun}`}
    onClick={(event) => { event.stopPropagation(); onToggle(); }}>★</button>;
}

// Files a restaurant you can change in another folder.
function MoveButton({ restaurant, onMove }) {
  if (!onMove || restaurant.access !== 'edit') return null;
  return <ActionIconButton action="move" label={`Move ${restaurant.name} to a folder`}
    onClick={(event) => { event.stopPropagation(); onMove(restaurant); }} />;
}

function TagList({ tags, onTagClick }) {
  if (!tags?.length) return null;
  return <ul className="tx-chips" aria-label="Tags">
    {tags.map((tag) => <li key={tag}>{onTagClick
      ? <button type="button" className="tx-chip tx-chip-button" onClick={() => onTagClick(tag)}
        aria-label={`Show restaurants tagged ${tag}`}>#{tag}</button>
      : <span className="tx-chip">#{tag}</span>}</li>)}
  </ul>;
}

// `pick` ({ checked, onToggle }) shows a tick box while picking several.
function PickBox({ restaurant, pick }) {
  if (!pick) return null;
  return <SelectBox label={`Select ${restaurant.name}`} checked={pick.checked} onChange={pick.onToggle} />;
}

export function RestaurantCard({ restaurant, onOpen, onToggleFavorite, onAddVisit, onTagClick, onMove, pick }) {
  return <article className={`tx-card tx-restaurant-card${pick?.checked ? ' is-selected' : ''}`}>
    <button type="button" className="tx-card-open" onClick={() => onOpen(restaurant.id)} aria-label={`Open ${restaurant.name}`}>
      <Thumb photoId={restaurant.coverPhotoId} className="tx-card-image" fallback="🍽" />
    </button>
    <div className="tx-card-body">
      <div className="tx-card-title">
        <PickBox restaurant={restaurant} pick={pick} />
        <h3><button type="button" className="title-button" onClick={() => onOpen(restaurant.id)}>{restaurant.name}</button></h3>
        <MoveButton restaurant={restaurant} onMove={onMove} />
        <FavoriteButton item={restaurant} onToggle={onToggleFavorite} noun="restaurant" />
      </div>
      <p className="tx-card-meta">{[restaurant.cuisine, PRICE_LABELS[restaurant.priceRange], locationText(restaurant)].filter(Boolean).join(' · ')}</p>
      <div className="tx-card-rating">
        {restaurant.averageRating !== null ? <StarDisplay rating={restaurant.averageRating} label="Average rating" />
          : <span className="tx-help">{restaurant.visitCount ? 'Not rated' : 'Not visited yet'}</span>}
        {restaurant.visitCount > 0 && <span className="tx-help">
          {plural(restaurant.visitCount, 'visit')} · last {shortDate(restaurant.lastVisit)}
        </span>}
      </div>
      {restaurant.favoriteDishes.length > 0 && <ul className="tx-chips" aria-label="Favorite dishes">
        {restaurant.favoriteDishes.slice(0, 3).map((dish) => <li key={dish} className="tx-chip">🍴 {dish}</li>)}
      </ul>}
      <TagList tags={tagsOf(restaurant)} onTagClick={onTagClick} />
      {restaurant.latestReview && <p className="tx-card-quote">“{restaurant.latestReview.length > 140
        ? `${restaurant.latestReview.slice(0, 140)}…` : restaurant.latestReview}”</p>}
      <div className="tx-card-tags">
        {restaurant.isVegetarianFriendly && <span className="tx-tag tx-tag-green">Vegetarian-friendly</span>}
        {!restaurant.isPrivate && <span className="tx-tag">Family</span>}
        {!restaurant.isOwner && <span className="tx-tag">Shared with you</span>}
      </div>
      {onAddVisit && restaurant.access === 'edit' && <button type="button" className="secondary-button tx-card-action"
        onClick={() => onAddVisit(restaurant)}>
        {restaurant.visitCount ? <><span aria-hidden="true">↻ </span>Visited again</> : <><span aria-hidden="true">✓ </span>We went!</>}
        <span className="visually-hidden"> — add a visit to {restaurant.name}</span></button>}
    </div>
  </article>;
}

// One restaurant as a compact row, for the list layout.
function RestaurantRow({ restaurant, onOpen, onToggleFavorite, onTagClick, onMove, onAddVisit, pick }) {
  return <li className={`rf-row${pick?.checked ? ' is-selected' : ''}`}>
    <button type="button" className="rf-row-thumb" onClick={() => onOpen(restaurant.id)} aria-label={`Open ${restaurant.name}`}>
      <Thumb photoId={restaurant.coverPhotoId} className="rf-row-image" fallback="🍽" />
    </button>
    <div className="rf-row-body">
      <h3><button type="button" className="title-button" onClick={() => onOpen(restaurant.id)}>{restaurant.name}</button></h3>
      <p className="tx-card-meta">{[restaurant.cuisine, PRICE_LABELS[restaurant.priceRange], locationText(restaurant)].filter(Boolean).join(' · ')}</p>
      <TagList tags={tagsOf(restaurant)} onTagClick={onTagClick} />
    </div>
    <div className="rf-row-rating">
      {restaurant.averageRating !== null ? <StarDisplay rating={restaurant.averageRating} label="Average rating" />
        : <span className="tx-help">{restaurant.visitCount ? 'Not rated' : 'Not visited yet'}</span>}
      {restaurant.visitCount > 0 && <span className="tx-help">{plural(restaurant.visitCount, 'visit')} · last {shortDate(restaurant.lastVisit)}</span>}
      {!restaurant.isOwner && <span className="tx-tag">Shared with you</span>}
    </div>
    <div className="rf-row-actions">
      <PickBox restaurant={restaurant} pick={pick} />
      {onAddVisit && !restaurant.visitCount && restaurant.access === 'edit' && <button type="button"
        className="secondary-button rf-row-went" onClick={() => onAddVisit(restaurant)}>
        <span aria-hidden="true">✓ </span>We went!<span className="visually-hidden"> — add a visit to {restaurant.name}</span></button>}
      <MoveButton restaurant={restaurant} onMove={onMove} />
      <FavoriteButton item={restaurant} onToggle={onToggleFavorite} noun="restaurant" />
    </div>
  </li>;
}

// One-tap filters for the most common cuisines and cities, so the Filters
// panel is not needed for the everyday "Indian near home" question.
function QuickFilters({ restaurants, filters, onPick }) {
  const groups = [['cuisine', 'Cuisine'], ['city', 'City']].map(([key, label]) => {
    const counts = new Map();
    restaurants.forEach((restaurant) => {
      const value = (restaurant[key] || '').trim();
      if (!value) return;
      const known = [...counts.keys()].find((item) => item.toLowerCase() === value.toLowerCase()) || value;
      counts.set(known, (counts.get(known) || 0) + 1);
    });
    const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6);
    return { key, label, top };
  }).filter((group) => group.top.length > 1);
  if (!groups.length) return null;
  return <div className="rf-quick">
    {groups.map(({ key, label, top }) => <div key={key} className="tx-matches" role="group" aria-label={`Filter by ${label.toLowerCase()}`}>
      <span className="tx-help">{label}:</span>
      {top.map(([value, count]) => {
        const active = (filters[key] || '').toLowerCase() === value.toLowerCase();
        return <button type="button" key={value} className={`tx-chip tx-chip-button${active ? ' tx-chip-on' : ''}`}
          aria-pressed={active} onClick={() => onPick(key, active ? '' : value)}>{value} <span className="tx-help">{count}</span></button>;
      })}
    </div>)}
  </div>;
}

export default function RestaurantJournal({
  restaurants, isLoading, onOpen, onAdd, onAddWishlist, onToggleFavorite, onTagClick, hidden, emptyState, tagFilter, onNewFolder, folderGroup,
  onMove, onSearchAll, onBulkStar, onBulkMove, onBulkDelete,
}) {
  const [picking, setPicking] = useState(false);
  const [pickedIds, setPickedIds] = useState([]);
  const stopPicking = () => { setPicking(false); setPickedIds([]); };
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sort, setSort] = usePersistentState('travel.restaurantSort', 'recent', (value) => SORTS.some((item) => item.id === value));
  const [view, setView] = useState('journal');
  const [layout, setLayout] = usePersistentState('restaurants.layout', 'grid', (value) => ['grid', 'list'].includes(value));
  const [showFilters, setShowFilters] = useState(false);
  const set = (key) => (event) => setFilters((current) => ({
    ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value,
  }));
  const options = useMemo(() => ({
    city: uniqueValues(restaurants, 'city'), state: uniqueValues(restaurants, 'state'),
    country: uniqueValues(restaurants, 'country'), cuisine: uniqueValues(restaurants, 'cuisine'),
  }), [restaurants]);
  const shown = useMemo(() => sortItems(
    filterRestaurants(restaurants, { ...filters, view }), sort,
    (item) => ({
      name: item.name, rating: item.averageRating, visits: item.visitCount,
      date: sort === 'oldest' ? item.firstVisit : item.lastVisit,
    }),
  ), [restaurants, filters, view, sort]);
  const wishlistCount = restaurants.filter((item) => item.isWishlist && !item.visitCount).length;
  const inView = useMemo(() => filterRestaurants(restaurants, { view }), [restaurants, view]);
  // Only restaurants you can change can be picked; deleting needs them all to be yours.
  const pickable = shown.filter((item) => item.access === 'edit');
  const picked = pickable.filter((item) => pickedIds.includes(item.id));
  const pickOf = (restaurant) => (picking && restaurant.access === 'edit' ? {
    checked: pickedIds.includes(restaurant.id),
    onToggle: () => setPickedIds((ids) => (ids.includes(restaurant.id) ? ids.filter((id) => id !== restaurant.id) : [...ids, restaurant.id])),
  } : null);
  const runOnPicked = async (action) => { if (await action(picked)) stopPicking(); };
  const activeFilters = Object.entries(filters).filter(([key, value]) => key !== 'query' && value).length;

  return <section hidden={hidden} aria-label="Restaurant journal" className="tx-section">
    <ModuleToolbar searchLabel="Search restaurants" searchPlaceholder="Search restaurants, dishes, reviews…"
      query={filters.query} onQueryChange={(query) => setFilters((current) => ({ ...current, query }))}>
      {onNewFolder && <button type="button" className="secondary-button" onClick={onNewFolder}><AddIcon />New folder</button>}
      {view === 'wishlist'
        ? <button type="button" className="primary-button" onClick={onAddWishlist}><AddIcon />Restaurant to try</button>
        : <button type="button" className="primary-button" onClick={() => onAdd()}><AddIcon />Restaurant</button>}
    </ModuleToolbar>
    {folderGroup}
    {/* The list's heading, with what it shows on the right, as Files in Documents. */}
    <GroupHeader id="rf-restaurants-heading" title={view === 'wishlist' ? 'Want to try' : 'Restaurants'} count={shown.length}>
      <div className="tx-segmented" role="group" aria-label="Which restaurants">
        <button type="button" aria-pressed={view === 'journal'} onClick={() => setView('journal')}>Visited</button>
        <button type="button" aria-pressed={view === 'wishlist'} onClick={() => setView('wishlist')}>Want to try{wishlistCount ? ` (${wishlistCount})` : ''}</button>
      </div>
      <label className="tx-inline-select">Sort
        <select value={sort} onChange={(event) => setSort(event.target.value)}>
          {SORTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <button type="button" className="secondary-button" aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
        <FilterIcon />Filters{activeFilters ? ` (${activeFilters})` : ''}
      </button>
      {onBulkStar && !picking && pickable.length > 0 && <button type="button" className="secondary-button"
        onClick={() => setPicking(true)}>Select</button>}
      <ViewToggle viewMode={layout} onChange={setLayout} />
    </GroupHeader>
    {picking && <SelectionBar count={picked.length} total={pickable.length} onDone={stopPicking}
      onSelectAll={() => setPickedIds(pickable.map((item) => item.id))}>
      <button type="button" className="secondary-button" onClick={() => runOnPicked(onBulkStar)}>
        <span aria-hidden="true">★ </span>{picked.every((item) => item.isFavorite) ? 'Unstar' : 'Star'}</button>
      <button type="button" className="secondary-button" onClick={() => onBulkMove(picked, stopPicking)}>Move</button>
      {picked.every((item) => item.isOwner) && <button type="button" className="secondary-button tx-danger-button"
        onClick={() => runOnPicked(onBulkDelete)}>Delete</button>}
    </SelectionBar>}
    {showFilters && <div className="tx-filters" role="group" aria-label="Restaurant filters">
      {['city', 'state', 'country', 'cuisine'].map((key) => <label key={key}>{key[0].toUpperCase() + key.slice(1)}
        <select value={filters[key]} onChange={set(key)}>
          <option value="">Any</option>
          {options[key].map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>)}
      <label>Rating<select value={filters.minRating} onChange={set('minRating')}>
        <option value="">Any</option>
        {[5, 4, 3, 2].map((value) => <option key={value} value={value}>{value === 5 ? '5 stars' : `${value}+ stars`}</option>)}
      </select></label>
      <label>Price<select value={filters.price} onChange={set('price')}>
        <option value="">Any</option>
        {Object.entries(PRICE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Visited from<input type="date" value={filters.from} onChange={set('from')} /></label>
      <label>to<input type="date" value={filters.to} onChange={set('to')} /></label>
      <label className="tx-check"><input type="checkbox" checked={filters.favorites} onChange={set('favorites')} />Starred</label>
      <label className="tx-check"><input type="checkbox" checked={filters.vegetarian} onChange={set('vegetarian')} />Vegetarian-friendly</label>
      <button type="button" className="link-button" onClick={() => setFilters({ ...EMPTY_FILTERS, query: filters.query })}>Clear filters</button>
    </div>}
    <QuickFilters restaurants={inView} filters={filters}
      onPick={(key, value) => setFilters((current) => ({ ...current, [key]: value }))} />
    {tagFilter}

    {isLoading && !restaurants.length ? <SkeletonCards label="Loading restaurants…" />
      : shown.length ? <>
        <p className="visually-hidden" role="status">{plural(shown.length, 'restaurant')}</p>
        {layout === 'list'
          ? <ul className="rf-list" aria-label="Restaurants">
            {shown.map((restaurant) => <RestaurantRow key={restaurant.id} restaurant={restaurant} onOpen={onOpen}
              onToggleFavorite={() => onToggleFavorite(restaurant)} onTagClick={onTagClick} onMove={onMove}
              onAddVisit={onAdd} pick={pickOf(restaurant)} />)}
          </ul>
          : <div className="tx-card-grid">
            {shown.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} onOpen={onOpen}
              onToggleFavorite={() => onToggleFavorite(restaurant)} onAddVisit={onAdd} onTagClick={onTagClick} onMove={onMove}
              pick={pickOf(restaurant)} />)}
          </div>}
      </> : emptyState && !restaurants.length ? emptyState
      : restaurants.length && (filters.query || activeFilters)
        ? <EmptyState icon="⌕" title="No restaurants match"
          action={onSearchAll && filters.query && <button type="button" className="secondary-button" onClick={onSearchAll}>
            Search all restaurants</button>}>
          {onSearchAll && filters.query ? 'Nothing here matches your search. It may be in another folder.'
            : 'Try clearing a filter or searching for something else.'}</EmptyState>
        // Counts include restaurants to try, which Visited hides: point to them.
        : view === 'journal' && wishlistCount
          ? <EmptyState icon="♡" color="rose" title="Nothing visited here yet"
            action={<button type="button" className="secondary-button" onClick={() => setView('wishlist')}>
              Show Want to try ({wishlistCount})</button>}>
            {plural(wishlistCount, 'restaurant')} here {wishlistCount === 1 ? 'is' : 'are'} on your Want to try list.</EmptyState>
        : view === 'wishlist'
          ? <EmptyState icon="♡" color="rose" title="No restaurants on your list yet"
            action={<button type="button" className="primary-button" onClick={onAddWishlist}><AddIcon />Restaurant to try</button>}>
            Keep track of places you’ve heard about and want to try.</EmptyState>
          : <EmptyState icon="🍽" color="orange" title="Start your restaurant journal"
            action={<button type="button" className="primary-button" onClick={() => onAdd()}><AddIcon />Add your first visit</button>}>
            Record where you ate, what you ordered, and how it was — then look back on your favorites.</EmptyState>}
  </section>;
}

function RatingBars({ ratings }) {
  const parts = [['ratingOverall', 'Overall'], ...RATING_PARTS].filter(([key]) => ratings[key] !== null);
  if (!parts.length) return null;
  return <dl className="tx-rating-bars">
    {parts.map(([key, label]) => <div key={key}>
      <dt>{label}</dt>
      <dd>
        <span className="tx-bar" aria-hidden="true"><span style={{ width: `${(ratings[key] / 5) * 100}%` }} /></span>
        <span className="tx-bar-value">{Number(ratings[key]).toFixed(1)}</span>
      </dd>
    </div>)}
  </dl>;
}

function CompareVisits({ visits }) {
  const columns = [...visits].reverse();
  const rows = [['ratingOverall', 'Overall'], ...RATING_PARTS]
    .filter(([key]) => columns.some((visit) => visit[key] !== null));
  return <div className="tx-table-wrap">
    <table className="data-table">
      <caption className="visually-hidden">Ratings and spending for each visit, oldest first</caption>
      <thead><tr><th scope="col">Visit</th>{columns.map((visit) => <th scope="col" key={visit.id}>
        #{visit.visitNumber}<small>{shortDate(visit.visitDate)}</small></th>)}</tr></thead>
      <tbody>
        {rows.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>
          {columns.map((visit, index) => {
            const previous = columns[index - 1]?.[key];
            const change = visit[key] !== null && previous !== null && previous !== undefined ? visit[key] - previous : 0;
            return <td key={visit.id}>{visit[key] ?? '—'}
              {change !== 0 && <span className="tx-change">{change > 0 ? ` ▲${change}` : ` ▼${-change}`}</span>}</td>;
          })}
        </tr>)}
        <tr><th scope="row">Spent</th>{columns.map((visit) => <td key={visit.id}>{money(visit.amountSpent, visit.currency) || '—'}</td>)}</tr>
        <tr><th scope="row">Dishes</th>{columns.map((visit) => <td key={visit.id}>{visit.dishes.map((dish) => dish.name).join(', ') || '—'}</td>)}</tr>
      </tbody>
    </table>
  </div>;
}

function VisitCard({ visit, canEdit, onEdit, onDelete, onPhotosChanged, onOpenTrip }) {
  const parts = RATING_PARTS.filter(([key]) => visit[key] !== null);
  return <article className="tx-visit">
    <header>
      <div>
        <h3>{shortDate(visit.visitDate)}{visit.visitTime ? ` · ${visit.visitTime}` : ''}</h3>
        <p className="tx-help">
          <span className={`tx-tag${visit.isFirstVisit ? ' tx-tag-green' : ''}`}>{visit.isFirstVisit ? 'First visit' : `Visit #${visit.visitNumber}`}</span>
          {visit.occasion && ` ${visit.occasion}`}
          {visit.companions.length > 0 && ` · with ${visit.companions.join(', ')}`}
          {visit.tripName && <> · <button type="button" className="link-button" onClick={() => onOpenTrip(visit.tripId)}>{visit.tripName}</button></>}
        </p>
      </div>
      <StarDisplay rating={visit.ratingOverall} label="Overall" />
    </header>
    {parts.length > 0 && <ul className="tx-mini-ratings">
      {parts.map(([key, label]) => <li key={key}>{label} <strong>{visit[key]}</strong>/5</li>)}
    </ul>}
    {visit.dishes.length > 0 && <ul className="tx-dish-list" aria-label="Dishes">
      {visit.dishes.map((dish) => <li key={dish.id}>
        <span>{dish.isFavorite && <span aria-label="Favorite">★ </span>}{dish.name}</span>
        {dish.rating && <StarDisplay rating={dish.rating} label={dish.name} />}
        {dish.notes && <small>{dish.notes}</small>}
      </li>)}
    </ul>}
    {visit.review && <p className="tx-review">{visit.review}</p>}
    <p className="tx-help">
      {visit.wouldRecommend === true && 'Would recommend. '}
      {visit.wouldRecommend === false && 'Would not recommend. '}
      {visit.amountSpent && `Spent ${money(visit.amountSpent, visit.currency)}.`}
    </p>
    <Gallery photos={visit.photos} canEdit={canEdit} onChanged={onPhotosChanged} />
    {canEdit && <div className="tx-row-actions">
      <PhotoUploadButton target="visit" targetId={visit.id} onDone={onPhotosChanged} label="Add photos" />
      <ActionIconButton action="edit" label={`Edit visit ${shortDate(visit.visitDate)}`} onClick={onEdit} />
      <ActionIconButton action="delete" label={`Delete visit ${shortDate(visit.visitDate)}`} onClick={onDelete} />
    </div>}
  </article>;
}

export function RestaurantDetail({
  restaurantId, restaurants, trips, companions, onBack, onChanged, onDeleted, onOpenTrip, notify, backLabel = 'Restaurants',
}) {
  const { folders } = useRestaurantFolders();
  const [restaurant, setRestaurant] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [dialog, setDialog] = useState(null);

  // isCurrent is false once the page closed or moved to another restaurant,
  // so a late answer does not replace what is on screen.
  const load = useCallback(async (isCurrent = () => true) => {
    try {
      const nextRestaurant = await travelApi.restaurant(restaurantId);
      if (!isCurrent()) return;
      setRestaurant(nextRestaurant);
      setLoadError('');
    } catch (error) {
      if (isCurrent()) setLoadError(error.message);
    }
  }, [restaurantId]);
  useEffect(() => {
    let isActive = true;
    load(() => isActive);
    return () => { isActive = false; };
  }, [load]);

  async function saved(next, message) {
    setDialog(null);
    setRestaurant(next);
    notify(message);
    onChanged();
  }

  async function photosChanged(result) {
    if (result?.uploaded !== undefined) notify(uploadSummary(result));
    await load();
    onChanged();
  }

  if (loadError) return <div className="tx-section"><button type="button" className="tx-back" onClick={onBack}>← {backLabel}</button>
    <p className="error-message" role="alert">{loadError}</p></div>;
  if (!restaurant) return <SkeletonDetail label="Loading restaurant…" />;

  const canEdit = restaurant.access === 'edit';
  const link = mapsLink(restaurant);
  const folder = folders.find((item) => item.id === restaurant.folderId);
  return <article className="tx-section tx-detail" aria-labelledby="tx-restaurant-title">
    <button type="button" className="tx-back" onClick={onBack}>← {backLabel}</button>
    <header className="tx-hero">
      <Thumb photoId={restaurant.coverPhotoId} className="tx-hero-image" fallback="🍽" />
      <div className="tx-hero-text">
        <p className="tx-eyebrow">{[restaurant.cuisine, PRICE_LABELS[restaurant.priceRange]].filter(Boolean).join(' · ') || 'Restaurant'}</p>
        <h2 id="tx-restaurant-title">{restaurant.name}
          {restaurant.isFavorite && <span className="tx-fav tx-fav-on" aria-label="Favorite"> ★</span>}</h2>
        <p>{locationText(restaurant, { withAddress: true })}</p>
        <div className="tx-hero-stats">
          {restaurant.averageRating !== null && <StarDisplay rating={restaurant.averageRating} label="Average rating" />}
          <span>{restaurant.visitCount ? plural(restaurant.visitCount, 'visit') : 'Not visited yet'}</span>
          {restaurant.firstVisit && <span>Since {shortDate(restaurant.firstVisit)}</span>}
          {restaurant.isVegetarianFriendly && <span className="tx-tag tx-tag-green">Vegetarian-friendly</span>}
          {folder && <span className="tx-tag">📁 {folderPath(folder, folders).map((item) => item.name).join(' › ')}</span>}
        </div>
        <TagList tags={tagsOf(restaurant)} />
        <div className="tx-hero-links">
          {link && <a href={link} target="_blank" rel="noreferrer">Open in Maps ↗</a>}
          {restaurant.website && <a href={restaurant.website} target="_blank" rel="noreferrer">Website ↗</a>}
        </div>
      </div>
    </header>

    <div className="tx-actions">
      {canEdit && <button type="button" className="primary-button" onClick={() => setDialog({ type: 'visit' })}><AddIcon />{restaurant.visitCount ? 'Visited again' : 'Add a visit'}</button>}
      {canEdit && <PhotoUploadButton target="restaurant" targetId={restaurant.id} onDone={photosChanged} />}
      {canEdit && <button type="button" className="secondary-button" onClick={() => travelApi.updateRestaurant(restaurant.id, { isFavorite: !restaurant.isFavorite })
        .then((next) => saved(next, next.isFavorite ? 'Marked as a favorite.' : 'Removed from favorites.')).catch((error) => notify(error.message))}>
        {restaurant.isFavorite ? 'Unfavorite' : 'Favorite'}</button>}
      {canEdit && <ActionIconButton action="edit" label="Edit details" onClick={() => setDialog({ type: 'edit' })} />}
      {restaurant.isOwner && <ActionIconButton action="share" label={restaurant.isPrivate ? 'Share restaurant' : 'Sharing settings'}
        onClick={() => setDialog({ type: 'share' })} />}
      {restaurant.isOwner && <ActionIconButton action="delete" label="Delete restaurant" onClick={() => setDialog({ type: 'delete' })} />}
    </div>
    {!canEdit && <p className="shared-banner" role="note">Shared with you to view. Only people with edit access can change it.</p>}
    {restaurant.notes && <p className="tx-note">{restaurant.notes}</p>}

    {restaurant.visitCount > 0 && <section className="card-panel" aria-labelledby="tx-ratings-heading">
      <h3 id="tx-ratings-heading">Ratings across {plural(restaurant.visitCount, 'visit')}</h3>
      <RatingBars ratings={restaurant.averageRatings} />
      {restaurant.favoriteDishes.length > 0 && <p className="tx-help">Most loved: {restaurant.favoriteDishes.join(', ')}</p>}
    </section>}

    {restaurant.visits.length > 1 && <section className="card-panel" aria-labelledby="tx-compare-heading">
      <h3 id="tx-compare-heading">Compare visits</h3>
      <CompareVisits visits={restaurant.visits} />
    </section>}

    <section aria-labelledby="tx-visits-heading" className="tx-stack">
      <h3 id="tx-visits-heading" className="tx-section-title">Visit history</h3>
      {restaurant.visits.length === 0 && <p className="tx-help">No visits yet. Add one when you go.</p>}
      {restaurant.visits.map((visit) => <VisitCard key={visit.id} visit={visit} canEdit={canEdit}
        onOpenTrip={onOpenTrip} onPhotosChanged={photosChanged}
        onEdit={() => setDialog({ type: 'editVisit', visit })} onDelete={() => setDialog({ type: 'deleteVisit', visit })} />)}
    </section>

    {restaurant.photos.length > 0 && <section className="card-panel" aria-labelledby="tx-restaurant-photos">
      <h3 id="tx-restaurant-photos">All photos ({restaurant.photos.length})</h3>
      <Gallery photos={restaurant.photos} canEdit={canEdit} onChanged={photosChanged} />
    </section>}

    {dialog?.type === 'visit' && <AddVisitDialog restaurants={restaurants} trips={trips} companions={companions}
      presetRestaurant={restaurant} onSaved={saved} onClose={() => setDialog(null)} />}
    {dialog?.type === 'editVisit' && <EditVisitDialog visit={dialog.visit} restaurantName={restaurant.name} trips={trips}
      companions={companions} onSaved={saved} onClose={() => setDialog(null)} />}
    {dialog?.type === 'edit' && <RestaurantDialog restaurant={restaurant} restaurants={restaurants} onSaved={saved}
      onClose={() => setDialog(null)} />}
    {dialog?.type === 'share' && <ShareDialog module="restaurant" itemType="item" item={restaurant}
      title={`Share ${restaurant.name}`} onClose={() => { setDialog(null); load(); }} />}
    {dialog?.type === 'deleteVisit' && <ConfirmDialog title="Delete this visit?" confirmLabel="Delete visit" danger
      onClose={() => setDialog(null)} onConfirm={async () => saved(await travelApi.deleteVisit(dialog.visit.id), 'Visit deleted.')}>
      <p>The visit on {shortDate(dialog.visit.visitDate)}, its dishes and its {plural(dialog.visit.photos.length, 'photo')} will be deleted. This cannot be undone.</p>
    </ConfirmDialog>}
    {dialog?.type === 'delete' && <ConfirmDialog title={`Delete ${restaurant.name}?`} confirmLabel="Delete" danger
      onClose={() => setDialog(null)} onConfirm={async () => {
        await travelApi.deleteRestaurant(restaurant.id);
        setDialog(null);
        onDeleted(restaurant);
      }}>
      <p>{restaurant.name} and its {plural(restaurant.visitCount, 'visit')} will be removed from your journal, your statistics and
        anyone you shared it with. You can undo this right after.</p>
    </ConfirmDialog>}
  </article>;
}
