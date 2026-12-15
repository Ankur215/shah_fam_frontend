// The travel journal: a filterable list of trips, and one trip's page with
// its day-by-day timeline, places, stays, meals, memories and photos.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EmptyState from './EmptyState';
import GroupHeader from './GroupHeader';
import ModuleToolbar from './ModuleToolbar';
import ViewToggle from './ViewToggle';
import ShareDialog from './Sharing';
import ConfirmDialog from './ConfirmDialog';
import { ActionIconButton, AddIcon, FilterIcon, PrintIcon } from './icons';
import { AddVisitDialog, EditVisitDialog } from './RestaurantDialogs';
import { DayDialog, HotelDialog, PlaceDialog, TripDialog } from './TripDialogs';
import { StarDisplay } from './TravelFields';
import { Gallery, PhotoUploadButton, Thumb, uploadSummary } from './TravelPhotos';
import { TripSummaryPanel } from './TravelAI';
import TripRouteMap from './TripRouteMap';
import { travelApi } from './travelApi';
import { restaurantsIn, useRestaurantFolders } from './restaurantFolders';
import { SkeletonCards, SkeletonDetail } from './TravelSkeleton';
import usePersistentState from './persistentState';
import {
  PLACE_ICONS, SORTS, TRIP_TYPES, buildTimeline, dateRange, filterTrips, locationText, mapsLink, money, plural,
  routeStops, shortDate, sortItems, uniqueValues,
} from './travelFormat';

const EMPTY_FILTERS = { query: '', year: '', country: '', state: '', tripType: '', minRating: '', favorites: false, from: '', to: '' };

function FavoriteTripButton({ trip, onToggle }) {
  if (trip.access !== 'edit') return trip.isFavorite ? <span className="tx-fav tx-fav-on" aria-label="Favorite">★</span> : null;
  return <button type="button" className={`tx-fav${trip.isFavorite ? ' tx-fav-on' : ''}`}
    aria-pressed={trip.isFavorite} aria-label={trip.isFavorite ? `Remove ${trip.name} from favorites` : `Mark ${trip.name} as a favorite`}
    onClick={() => onToggle(trip)}>★</button>;
}

// "3 places · 5 meals · 2 stays · 40 photos" for a trip.
function tripCounts(counts) {
  return [counts.places && plural(counts.places, 'place'), counts.restaurants && plural(counts.restaurants, 'meal'),
    counts.hotels && plural(counts.hotels, 'stay'), counts.photos && plural(counts.photos, 'photo')].filter(Boolean).join(' · ');
}

// One trip as a compact row, for the list layout (as restaurants have).
function TripRow({ trip, onOpen, onToggleFavorite }) {
  return <li className="rf-row">
    <button type="button" className="rf-row-thumb" onClick={() => onOpen(trip.id)} aria-label={`Open ${trip.name}`}>
      <Thumb photoId={trip.coverPhotoId} className="rf-row-image" fallback="🧳" />
    </button>
    <div className="rf-row-body">
      <h3><button type="button" className="title-button" onClick={() => onOpen(trip.id)}>{trip.name}</button></h3>
      <p className="tx-card-meta">{[dateRange(trip.startDate, trip.endDate), trip.destination || locationText(trip)].filter(Boolean).join(' · ')}</p>
      {tripCounts(trip.counts) && <p className="tx-help">{tripCounts(trip.counts)}</p>}
    </div>
    <div className="rf-row-rating">
      {trip.rating ? <StarDisplay rating={trip.rating} label="Trip rating" /> : <span className="tx-help">Not rated</span>}
      <span className="tx-help">{plural(trip.durationDays, 'day')}{trip.tripType ? ` · ${trip.tripType}` : ''}</span>
      {!trip.isOwner && <span className="tx-tag">Shared with you</span>}
    </div>
    <div className="rf-row-actions"><FavoriteTripButton trip={trip} onToggle={onToggleFavorite} /></div>
  </li>;
}

export function TripCard({ trip, onOpen, onToggleFavorite }) {
  return <article className="tx-card tx-trip-card">
    <button type="button" className="tx-card-open" onClick={() => onOpen(trip.id)} aria-label={`Open ${trip.name}`}>
      <Thumb photoId={trip.coverPhotoId} className="tx-card-image" fallback="🧳" />
      <span className="tx-card-date">{dateRange(trip.startDate, trip.endDate)}</span>
    </button>
    <div className="tx-card-body">
      <div className="tx-card-title">
        <h3><button type="button" className="title-button" onClick={() => onOpen(trip.id)}>{trip.name}</button></h3>
        <FavoriteTripButton trip={trip} onToggle={onToggleFavorite} />
      </div>
      <p className="tx-card-meta">{[trip.destination, locationText(trip)].filter(Boolean).join(' · ') || 'No destination yet'}</p>
      <div className="tx-card-rating">
        {trip.rating ? <StarDisplay rating={trip.rating} label="Trip rating" /> : <span className="tx-help">Not rated</span>}
        <span className="tx-help">{plural(trip.durationDays, 'day')}{trip.tripType ? ` · ${trip.tripType}` : ''}</span>
      </div>
      <p className="tx-help tx-card-counts">{tripCounts(trip.counts)}</p>
      <div className="tx-card-tags">
        {!trip.isPrivate && <span className="tx-tag">Family</span>}
        {!trip.isOwner && <span className="tx-tag">Shared with you</span>}
      </div>
    </div>
  </article>;
}

export default function TripJournal({ trips, isLoading, onOpen, onAdd, onToggleFavorite, hidden }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sort, setSort] = usePersistentState('travel.tripSort', 'recent', (value) => SORTS.some((item) => item.id === value));
  const [layout, setLayout] = usePersistentState('trips.layout', 'grid', (value) => ['grid', 'list'].includes(value));
  const [showFilters, setShowFilters] = useState(false);
  const set = (key) => (event) => setFilters((current) => ({
    ...current, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value,
  }));
  const years = useMemo(() => [...new Set(trips.map((trip) => trip.startDate.slice(0, 4)))].sort().reverse(), [trips]);
  const shown = useMemo(() => sortItems(filterTrips(trips, filters), sort,
    (trip) => ({ name: trip.name, rating: trip.rating, date: trip.startDate })), [trips, filters, sort]);
  const activeFilters = Object.entries(filters).filter(([key, value]) => key !== 'query' && value).length;

  return <section hidden={hidden} aria-label="Travel journal" className="tx-section">
    <ModuleToolbar searchLabel="Search trips" searchPlaceholder="Search trips, places, companions…"
      query={filters.query} onQueryChange={(query) => setFilters((current) => ({ ...current, query }))}>
      <button type="button" className="primary-button" onClick={onAdd}><AddIcon />Trip</button>
    </ModuleToolbar>
    {/* The list's heading, with how it is shown on the right, as Restaurants. */}
    <GroupHeader id="tx-trips-heading" title="Trips" count={shown.length}>
      <label className="tx-inline-select">Sort
        <select value={sort} onChange={(event) => setSort(event.target.value)}>
          {SORTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <button type="button" className="secondary-button" aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
        <FilterIcon />Filters{activeFilters ? ` (${activeFilters})` : ''}
      </button>
      <ViewToggle viewMode={layout} onChange={setLayout} />
    </GroupHeader>
    {showFilters && <div className="tx-filters" role="group" aria-label="Trip filters">
      <label>Year<select value={filters.year} onChange={set('year')}><option value="">Any</option>
        {years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
      <label>Country<select value={filters.country} onChange={set('country')}><option value="">Any</option>
        {uniqueValues(trips, 'country').map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>State<select value={filters.state} onChange={set('state')}><option value="">Any</option>
        {uniqueValues(trips, 'state').map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>Type<select value={filters.tripType} onChange={set('tripType')}><option value="">Any</option>
        {TRIP_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
      <label>Rating<select value={filters.minRating} onChange={set('minRating')}><option value="">Any</option>
        {[5, 4, 3].map((value) => <option key={value} value={value}>{value === 5 ? '5 stars' : `${value}+ stars`}</option>)}</select></label>
      <label>From<input type="date" value={filters.from} onChange={set('from')} /></label>
      <label>to<input type="date" value={filters.to} onChange={set('to')} /></label>
      <label className="tx-check"><input type="checkbox" checked={filters.favorites} onChange={set('favorites')} />Favorites</label>
      <button type="button" className="link-button" onClick={() => setFilters({ ...EMPTY_FILTERS, query: filters.query })}>Clear filters</button>
    </div>}
    {isLoading && !trips.length ? <SkeletonCards label="Loading trips…" />
      : shown.length ? <>
        <p className="visually-hidden" role="status">{plural(shown.length, 'trip')}</p>
        {layout === 'list'
          ? <ul className="rf-list" aria-label="Trips">
            {shown.map((trip) => <TripRow key={trip.id} trip={trip} onOpen={onOpen} onToggleFavorite={onToggleFavorite} />)}
          </ul>
          : <div className="tx-card-grid">{shown.map((trip) => <TripCard key={trip.id} trip={trip} onOpen={onOpen} onToggleFavorite={onToggleFavorite} />)}</div>}
      </> : trips.length
        ? <EmptyState icon="⌕" title="No trips match">Try clearing a filter or searching for something else.</EmptyState>
        : <EmptyState icon="🧳" color="blue" title="Your travel journal is waiting"
          action={<button type="button" className="primary-button" onClick={onAdd}><AddIcon />Add your first trip</button>}>
          Record each trip day by day — where you went, where you stayed and ate, and what you’ll always remember.</EmptyState>}
  </section>;
}

function TimelineItem({ item, canEdit, onEdit }) {
  const detail = item.detail;
  const rating = item.kind === 'meal' ? detail.ratingOverall : detail.rating;
  const extra = item.kind === 'place' ? [detail.category, detail.description].filter(Boolean).join(' — ')
    : item.kind === 'meal' ? [detail.restaurant?.cuisine, detail.dishes.map((dish) => dish.name).join(', ')].filter(Boolean).join(' — ')
      : detail.roomType;
  return <li className="tx-timeline-item">
    <span className="tx-timeline-icon" aria-hidden="true">{item.icon}</span>
    <div>
      <p className="tx-timeline-title">
        {item.time && <span className="tx-time">{item.time}</span>}
        {canEdit ? <button type="button" className="title-button" onClick={onEdit}>{item.title}</button> : <strong>{item.title}</strong>}
        {rating ? <StarDisplay rating={rating} label={item.title} /> : null}
      </p>
      {extra && <p className="tx-help">{extra}</p>}
      {item.kind === 'place' && detail.special && <p className="tx-quote-small">✨ {detail.special}</p>}
      {item.kind === 'place' && detail.tips && <p className="tx-help">Tip: {detail.tips}</p>}
    </div>
  </li>;
}

// Day buttons that stay at the top while the timeline scrolls, marking the
// day currently on screen.
function DayStrip({ days }) {
  const [current, setCurrent] = useState(days[0]?.id);
  const strip = useRef(null);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length) setCurrent(Number(visible[0].target.dataset.dayId));
    }, { rootMargin: '-70px 0px -55% 0px' });
    days.forEach((day) => {
      const node = document.getElementById(`tx-day-${day.id}`);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [days]);
  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [current]);
  return <nav className="tx-day-strip tx-no-print" aria-label="Jump to a day" ref={strip}>
    {days.map((day) => <button type="button" key={day.id} aria-current={day.id === current ? 'true' : undefined}
      onClick={() => {
        setCurrent(day.id);
        const node = document.getElementById(`tx-day-${day.id}`);
        node?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        node?.querySelector('h4')?.focus({ preventScroll: true });
      }}>
      <strong>Day {day.number}</strong>
      <small>{day.dayDate ? shortDate(day.dayDate).replace(/, \d{4}$/, '') : day.title || ' '}</small>
    </button>)}
  </nav>;
}

// The restaurants saved in the trip's restaurant folder (such as "NC").
function FolderRestaurants({ folderId, restaurants, onOpenRestaurant }) {
  const { folders } = useRestaurantFolders();
  const folder = folders.find((item) => item.id === folderId);
  const saved = restaurantsIn(restaurants, folderId);
  if (!folder) return null;
  return <section className="card-panel" aria-labelledby="tx-folder-restaurants-heading">
    <h3 id="tx-folder-restaurants-heading">Restaurants in {folder.name}</h3>
    {saved.length ? <ul className="tx-place-list">
      {saved.map((restaurant) => <li key={restaurant.id}>
        <span aria-hidden="true">🍽</span>
        <div>
          <p className="tx-timeline-title">
            <button type="button" className="title-button" onClick={() => onOpenRestaurant(restaurant.id)}>{restaurant.name}</button>
            {restaurant.averageRating !== null && <StarDisplay rating={restaurant.averageRating} label={restaurant.name} />}
          </p>
          <p className="tx-help">{[restaurant.cuisine, locationText(restaurant), ...(restaurant.tags || []).map((tag) => `#${tag}`)]
            .filter(Boolean).join(' · ')}</p>
        </div>
      </li>)}
    </ul> : <p className="tx-help">No restaurants saved in {folder.name} yet.</p>}
  </section>;
}

export function TripDetail({ tripId, trips, restaurants, companions, aiEnabled, onBack, onChanged, onDeleted, onOpenRestaurant, notify }) {
  const [trip, setTrip] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [dialog, setDialog] = useState(null);

  // isCurrent is false once the page closed or moved to another trip, so a
  // late answer does not replace what is on screen.
  const load = useCallback(async (isCurrent = () => true) => {
    try {
      const nextTrip = await travelApi.trip(tripId);
      if (!isCurrent()) return;
      setTrip(nextTrip);
      setLoadError('');
    } catch (error) {
      if (isCurrent()) setLoadError(error.message);
    }
  }, [tripId]);
  useEffect(() => {
    let isActive = true;
    load(() => isActive);
    return () => { isActive = false; };
  }, [load]);

  const timeline = useMemo(() => buildTimeline(trip), [trip]);
  const stops = useMemo(() => routeStops(timeline), [timeline]);

  async function refresh(message) {
    setDialog(null);
    if (message) notify(message);
    await load();
    onChanged();
  }

  if (loadError) return <div className="tx-section"><button type="button" className="tx-back" onClick={onBack}>← Trips</button>
    <p className="error-message" role="alert">{loadError}</p></div>;
  if (!trip) return <SkeletonDetail label="Loading trip…" />;

  const canEdit = trip.access === 'edit';
  const nextDayDate = (() => {
    const last = [...trip.days].reverse().find((day) => day.dayDate)?.dayDate;
    if (!last) return trip.startDate;
    const next = new Date(`${last}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const value = next.toISOString().slice(0, 10);
    return trip.endDate && value > trip.endDate ? '' : value;
  })();
  const photoLabel = (photo) => {
    if (photo.placeId) return trip.places.find((place) => place.id === photo.placeId)?.name;
    if (photo.hotelId) return trip.hotels.find((hotel) => hotel.id === photo.hotelId)?.name;
    if (photo.visitId) return trip.restaurantVisits.find((visit) => visit.id === photo.visitId)?.restaurant?.name;
    if (photo.dayId) {
      const index = trip.days.findIndex((day) => day.id === photo.dayId);
      return index >= 0 ? `Day ${index + 1}` : '';
    }
    return '';
  };
  const editItem = (item) => setDialog(item.kind === 'place' ? { type: 'place', place: item.detail }
    : item.kind === 'meal' ? { type: 'editMeal', visit: item.detail } : { type: 'hotel', hotel: item.detail });
  // Counted from the companions (plus you), unless the trip was saved with a number.
  const travelers = trip.travelerCount || (trip.companions.length ? trip.companions.length + 1 : 0);
  // "Highlights" was merged into favorite moments; older trips may have both.
  const moments = [trip.highlights, trip.memories].filter(Boolean).join('\n\n');
  const hasMemories = trip.summary || trip.highlights || trip.memories || trip.couldBeBetter || trip.notes
    || trip.wouldRecommend !== null || trip.wouldVisitAgain !== null;

  function printTrip() {
    document.body.classList.add('tx-printing');
    const done = () => { document.body.classList.remove('tx-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);
  }

  return <article className="tx-section tx-detail tx-trip-detail" aria-labelledby="tx-trip-title">
    <button type="button" className="tx-back" onClick={onBack}>← Trips</button>
    <header className={`tx-story${trip.coverPhotoId ? ' tx-story-photo' : ''}`}>
      {trip.coverPhotoId && <Thumb photoId={trip.coverPhotoId} full className="tx-story-image" fallback="" />}
      <div className="tx-story-text">
        <p className="tx-eyebrow">{[trip.tripType, dateRange(trip.startDate, trip.endDate)].filter(Boolean).join(' · ')}</p>
        <h2 id="tx-trip-title">{trip.name}{trip.isFavorite && <span className="tx-fav tx-fav-on" aria-label="Favorite"> ★</span>}</h2>
        {(trip.destination || locationText(trip)) && <p className="tx-story-place">
          <span aria-hidden="true">📍 </span>{[trip.destination, locationText(trip)].filter(Boolean).join(' · ')}</p>}
        <ul className="tx-story-facts" aria-label="Trip at a glance">
          {trip.rating && <li><StarDisplay rating={trip.rating} label="Trip rating" /></li>}
          <li>{plural(trip.durationDays, 'day')}</li>
          {trip.transportation && <li>By {trip.transportation.toLowerCase()}</li>}
          {travelers > 0 && <li>{plural(travelers, 'traveler')}
            {trip.companions.length > 0 && `: ${trip.companions.join(', ')}`}</li>}
          {trip.places.length > 0 && <li>{plural(trip.places.length, 'place')}</li>}
          {trip.restaurantVisits.length > 0 && <li>{plural(trip.restaurantVisits.length, 'meal')}</li>}
          {(trip.budget || trip.actualCost) && <li>
            {trip.budget && `Budget ${money(trip.budget, trip.currency)}`}{trip.budget && trip.actualCost && ' · '}
            {trip.actualCost && `Spent ${money(trip.actualCost, trip.currency)}`}</li>}
        </ul>
      </div>
    </header>

    <div className="tx-actions">
      {canEdit && <button type="button" className="primary-button" onClick={() => setDialog({ type: 'day' })}><AddIcon />Day</button>}
      {canEdit && <button type="button" className="secondary-button" onClick={() => setDialog({ type: 'place' })}><AddIcon />Place</button>}
      {canEdit && <button type="button" className="secondary-button" onClick={() => setDialog({ type: 'meal' })}><AddIcon />Meal</button>}
      {canEdit && <button type="button" className="secondary-button" onClick={() => setDialog({ type: 'hotel' })}><AddIcon />Stay</button>}
      {canEdit && <PhotoUploadButton target="trip" targetId={trip.id} onDone={(result) => refresh(uploadSummary(result))} />}
      {canEdit && <ActionIconButton action="edit" label="Edit trip" onClick={() => setDialog({ type: 'edit' })} />}
      {trip.isOwner && <ActionIconButton action="share" label={trip.isPrivate ? 'Share trip' : 'Sharing settings'}
        onClick={() => setDialog({ type: 'share' })} />}
      <button type="button" className="secondary-button" onClick={printTrip}><PrintIcon />Print / Save as PDF</button>
      {trip.isOwner && <ActionIconButton action="delete" label="Delete trip" onClick={() => setDialog({ type: 'delete' })} />}
    </div>
    {!canEdit && <p className="shared-banner" role="note">Shared with you to view. Only people with edit access can change it.</p>}

    {aiEnabled && <TripSummaryPanel trip={trip} canEdit={canEdit}
      onSave={async (text) => { await travelApi.updateTrip(trip.id, { summary: text }); await refresh('Summary saved to the trip.'); }} />}

    {hasMemories && <section className="card-panel tx-memories" aria-labelledby="tx-memories-heading">
      <h3 id="tx-memories-heading">Trip memories</h3>
      {trip.summary && <p className="tx-lead">{trip.summary}</p>}
      <div className="tx-memory-grid">
        {moments && <div><h4>Highlights & favorite moments</h4><p>{moments}</p></div>}
        {trip.couldBeBetter && <div><h4>What could have been better</h4><p>{trip.couldBeBetter}</p></div>}
        {trip.notes && <div><h4>Notes</h4><p>{trip.notes}</p></div>}
      </div>
      <p className="tx-help">
        {trip.wouldRecommend !== null && (trip.wouldRecommend ? 'We’d recommend this destination. ' : 'We wouldn’t recommend this destination. ')}
        {trip.wouldVisitAgain !== null && (trip.wouldVisitAgain ? 'We’d visit again.' : 'Once was enough.')}
      </p>
    </section>}

    {stops.length > 0 && <section className="card-panel tx-no-print" aria-labelledby="tx-route-heading">
      <h3 id="tx-route-heading">Route</h3>
      <TripRouteMap stops={stops} />
      {stops.length < timeline.days.reduce((sum, day) => sum + day.items.length, timeline.loose.length) && <p className="tx-help">
        Only stops with a map pin are shown. {canEdit ? 'Edit a place, stay or restaurant and paste a map link to add it.' : ''}</p>}
    </section>}

    <section className="card-panel" aria-labelledby="tx-timeline-heading">
      <h3 id="tx-timeline-heading">Timeline</h3>
      {timeline.days.length > 1 && <DayStrip days={timeline.days} />}
      {timeline.days.length === 0 && timeline.loose.length === 0 && <p className="tx-help">
        {canEdit ? 'Add a day for each day of the trip, then add the places you visited and where you ate.' : 'No timeline yet.'}</p>}
      <ol className="tx-timeline">
        {timeline.days.map((day) => <li key={day.id} id={`tx-day-${day.id}`} data-day-id={day.id} className="tx-day">
          <div className="tx-day-head">
            <h4 tabIndex={-1}>Day {day.number}{day.title ? ` – ${day.title}` : ''}</h4>
            {day.dayDate && <span className="tx-help">{shortDate(day.dayDate)}</span>}
            {canEdit && <span className="tx-day-actions">
              <button type="button" className="link-button" onClick={() => setDialog({ type: 'place', presetDayId: day.id })}>+ Place</button>
              <ActionIconButton action="edit" label={`Edit day ${day.number}`} onClick={() => setDialog({ type: 'day', day, number: day.number })} />
              <PhotoUploadButton target="day" targetId={day.id} label="+ Photos" onDone={(result) => refresh(uploadSummary(result))} />
              <ActionIconButton action="delete" label={`Remove day ${day.number}`} onClick={() => setDialog({ type: 'deleteDay', day })} />
            </span>}
          </div>
          {day.journal && <p className="tx-journal">{day.journal}</p>}
          {day.items.length > 0 && <ul className="tx-timeline-items">
            {day.items.map((item) => <TimelineItem key={`${item.kind}-${item.id}`} item={item} canEdit={canEdit} onEdit={() => editItem(item)} />)}
          </ul>}
          <Gallery photos={trip.photos.filter((photo) => photo.dayId === day.id)} canEdit={canEdit} onChanged={() => refresh()} />
        </li>)}
        {timeline.loose.length > 0 && <li className="tx-day">
          <div className="tx-day-head"><h4>{timeline.days.length ? 'Other moments' : 'Places & meals'}</h4></div>
          <ul className="tx-timeline-items">
            {timeline.loose.map((item) => <TimelineItem key={`${item.kind}-${item.id}`} item={item} canEdit={canEdit} onEdit={() => editItem(item)} />)}
          </ul>
        </li>}
      </ol>
    </section>

    {trip.hotels.length > 0 && <section className="card-panel" aria-labelledby="tx-hotels-heading">
      <h3 id="tx-hotels-heading">Where we stayed</h3>
      <div className="tx-stack">
        {trip.hotels.map((hotel) => <div key={hotel.id} className="tx-stay">
          <div className="tx-stay-head">
            <strong>🏨 {hotel.name}</strong>
            {hotel.rating && <StarDisplay rating={hotel.rating} label={hotel.name} />}
          </div>
          <p className="tx-help">{[dateRange(hotel.checkIn, hotel.checkOut), hotel.roomType, money(hotel.cost, hotel.currency),
            locationText(hotel, { withAddress: true })].filter(Boolean).join(' · ')}</p>
          {hotel.bookingReference && <p className="tx-help">Booking reference: {hotel.bookingReference}</p>}
          {hotel.review && <p>{hotel.review}</p>}
          <Gallery photos={trip.photos.filter((photo) => photo.hotelId === hotel.id)} canEdit={canEdit} onChanged={() => refresh()} />
          {canEdit && <div className="tx-row-actions">
            <PhotoUploadButton target="hotel" targetId={hotel.id} label="Add photos" onDone={(result) => refresh(uploadSummary(result))} />
            <ActionIconButton action="edit" label={`Edit stay ${hotel.name}`} onClick={() => setDialog({ type: 'hotel', hotel })} />
            <ActionIconButton action="delete" label={`Remove stay ${hotel.name}`} onClick={() => setDialog({ type: 'deleteHotel', hotel })} />
          </div>}
        </div>)}
      </div>
    </section>}

    {trip.places.length > 0 && <section className="card-panel" aria-labelledby="tx-places-heading">
      <h3 id="tx-places-heading">Places visited ({trip.places.length})</h3>
      <ul className="tx-place-list">
        {trip.places.map((place) => <li key={place.id}>
          <span aria-hidden="true">{PLACE_ICONS[place.category] || '📍'}</span>
          <div>
            <p className="tx-timeline-title"><strong>{place.name}</strong>{place.rating && <StarDisplay rating={place.rating} label={place.name} />}</p>
            <p className="tx-help">{[place.category, shortDate(place.visitDate), locationText(place)].filter(Boolean).join(' · ')}
              {place.wouldVisitAgain === true && ' · Would visit again'}</p>
            <Gallery photos={trip.photos.filter((photo) => photo.placeId === place.id)} canEdit={canEdit} onChanged={() => refresh()} />
          </div>
          <span className="tx-row-actions">
            {mapsLink(place) && <a className="link-button" href={mapsLink(place)} target="_blank" rel="noreferrer">Map ↗</a>}
            {canEdit && <PhotoUploadButton target="place" targetId={place.id} label="+ Photos" onDone={(result) => refresh(uploadSummary(result))} />}
            {canEdit && <ActionIconButton action="edit" label={`Edit place ${place.name}`} onClick={() => setDialog({ type: 'place', place })} />}
            {canEdit && <ActionIconButton action="delete" label={`Remove place ${place.name}`} onClick={() => setDialog({ type: 'deletePlace', place })} />}
          </span>
        </li>)}
      </ul>
    </section>}

    {trip.restaurantVisits.length > 0 && <section className="card-panel" aria-labelledby="tx-meals-heading">
      <h3 id="tx-meals-heading">Restaurants & cafés</h3>
      <ul className="tx-place-list">
        {trip.restaurantVisits.map((visit) => <li key={visit.id}>
          <span aria-hidden="true">🍽</span>
          <div>
            <p className="tx-timeline-title">
              <button type="button" className="title-button" onClick={() => onOpenRestaurant(visit.restaurantId)}>{visit.restaurant?.name}</button>
              {visit.ratingOverall && <StarDisplay rating={visit.ratingOverall} label={visit.restaurant?.name} />}
            </p>
            <p className="tx-help">{[shortDate(visit.visitDate), visit.restaurant?.cuisine, visit.occasion].filter(Boolean).join(' · ')}</p>
            {visit.dishes.length > 0 && <p className="tx-help">Ordered: {visit.dishes.map((dish) => dish.name).join(', ')}</p>}
            {visit.review && <p className="tx-quote-small">“{visit.review}”</p>}
          </div>
        </li>)}
      </ul>
    </section>}

    {trip.restaurantFolderId && <FolderRestaurants folderId={trip.restaurantFolderId} restaurants={restaurants}
      onOpenRestaurant={onOpenRestaurant} />}

    <section className="card-panel" aria-labelledby="tx-photos-heading">
      <h3 id="tx-photos-heading">Photo gallery ({trip.photos.length})</h3>
      <Gallery photos={trip.photos} canEdit={canEdit} onChanged={() => refresh()} contextLabel={photoLabel}
        emptyText={canEdit ? 'Add photos to the trip, a day, a place or a stay — they all show up here.' : 'No photos yet.'} />
    </section>

    {dialog?.type === 'edit' && <TripDialog trip={trip} companions={companions} onClose={() => setDialog(null)}
      onSaved={(_, message) => refresh(message)} />}
    {dialog?.type === 'day' && <DayDialog tripId={trip.id} day={dialog.day} dayNumber={dialog.number || trip.days.length + 1}
      suggestedDate={nextDayDate} onClose={() => setDialog(null)} onSaved={(_, message) => refresh(message)} />}
    {dialog?.type === 'place' && <PlaceDialog trip={trip} place={dialog.place} presetDayId={dialog.presetDayId}
      onClose={() => setDialog(null)} onSaved={(_, message) => refresh(message)} />}
    {dialog?.type === 'hotel' && <HotelDialog trip={trip} hotel={dialog.hotel} onClose={() => setDialog(null)}
      onSaved={(_, message) => refresh(message)} />}
    {dialog?.type === 'meal' && <AddVisitDialog restaurants={restaurants} trips={trips} companions={companions}
      presetTripId={trip.id} onClose={() => setDialog(null)} onSaved={(_, message) => refresh(message)} />}
    {dialog?.type === 'editMeal' && <EditVisitDialog visit={dialog.visit} restaurantName={dialog.visit.restaurant?.name || 'restaurant'}
      trips={trips} companions={companions} onClose={() => setDialog(null)} onSaved={(_, message) => refresh(message)} />}
    {dialog?.type === 'share' && <ShareDialog module="trip" itemType="item" item={trip} title={`Share ${trip.name}`}
      onClose={() => { setDialog(null); load(); }} />}
    {dialog?.type === 'deleteDay' && <ConfirmDialog title="Remove this day?" confirmLabel="Remove day" danger onClose={() => setDialog(null)}
      onConfirm={async () => { await travelApi.deletePart('days', dialog.day.id); await refresh('Day removed.'); }}>
      <p>The day’s title and journal entry will be deleted. Places, meals and photos from that day stay on the trip.</p>
    </ConfirmDialog>}
    {dialog?.type === 'deletePlace' && <ConfirmDialog title={`Remove ${dialog.place.name}?`} confirmLabel="Remove" danger
      onClose={() => setDialog(null)} onConfirm={async () => { await travelApi.deletePart('places', dialog.place.id); await refresh('Place removed.'); }}>
      <p>This place and its photos will be deleted. This cannot be undone.</p>
    </ConfirmDialog>}
    {dialog?.type === 'deleteHotel' && <ConfirmDialog title={`Remove ${dialog.hotel.name}?`} confirmLabel="Remove" danger
      onClose={() => setDialog(null)} onConfirm={async () => { await travelApi.deletePart('hotels', dialog.hotel.id); await refresh('Stay removed.'); }}>
      <p>This stay and its photos will be deleted. This cannot be undone.</p>
    </ConfirmDialog>}
    {dialog?.type === 'delete' && <ConfirmDialog title={`Delete ${trip.name}?`} confirmLabel="Delete trip" danger onClose={() => setDialog(null)}
      onConfirm={async () => { await travelApi.deleteTrip(trip.id); setDialog(null); onDeleted(trip); }}>
      <p>The trip, its timeline, places, stays and photos will be removed from your journal, your statistics and anyone you
        shared it with. Restaurant visits stay in your restaurant journal. You can undo this right after.</p>
    </ConfirmDialog>}
  </article>;
}
