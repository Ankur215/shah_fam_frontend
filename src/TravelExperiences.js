// Travel & Experiences: a family memory book of trips and places — with a
// dashboard, a journal, a map, analytics and AI search. The restaurant journal
// has its own page (RestaurantsPage); restaurants still appear here in the map,
// insights and trips. Everything shown comes from records the family has added.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import './TravelExperiences.css';
import FormDialog from './FormDialog';
import UndoToast from './UndoToast';
import {
  AddIcon, CalendarIcon, DownloadIcon, MapIcon, OverviewIcon, PlaneIcon,
  SettingsIcon, SparkleIcon, StarIcon, TabIcon, UploadIcon,
} from './icons';
import usePersistentState from './persistentState';
import { RestaurantDetail } from './RestaurantJournal';
import { AddVisitDialog, RestaurantDialog } from './RestaurantDialogs';
import TripJournal, { TripDetail } from './TripJournal';
import { TripDialog } from './TripDialogs';
import TravelAnalytics, { TravelDashboard } from './TravelAnalytics';
import TravelMap from './TravelMap';
import TravelYearReview from './TravelYearReview';
import TravelWishlist, { WishlistDialog } from './TravelWishlist';
import { AiPanel } from './TravelAI';
import { StarDisplay, TextField } from './TravelFields';
import { Thumb } from './TravelPhotos';
import { travelApi } from './travelApi';
import { SORTS, knownCompanions, plural, shortDate, sortItems } from './travelFormat';

const TABS = [
  { id: 'dashboard', label: 'Overview', icon: OverviewIcon, color: 'indigo' },
  { id: 'trips', label: 'Trips', icon: PlaneIcon, color: 'blue' },
  { id: 'map', label: 'Map', icon: MapIcon, color: 'teal' },
  { id: 'insights', label: 'Insights & AI', icon: SparkleIcon, color: 'purple' },
  { id: 'review', label: 'Year in review', icon: CalendarIcon, color: 'amber' },
  { id: 'wishlist', label: 'Wishlist', icon: StarIcon, color: 'rose' },
];
const RESULT_TYPES = { trip: ['🧳', 'Trip'], journal: ['📖', 'Journal'], place: ['📍', 'Place'], hotel: ['🏨', 'Hotel'],
  restaurant: ['🍽', 'Restaurant'], wishlist: ['☆', 'Wishlist'] };

function AddMenu({ onPick }) {
  const menu = useRef(null);
  useEffect(() => {
    function dismiss(event) {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  const pick = (type) => { menu.current.open = false; onPick(type); };
  return <details className="tx-add-menu" ref={menu}>
    <summary className="primary-button"><AddIcon />Experience</summary>
    <div className="tx-add-options" role="menu">
      <button type="button" role="menuitem" onClick={() => pick('visit')}><span aria-hidden="true">🍽</span>
        <span><strong>Restaurant visit</strong><small>Where you ate and how it was</small></span></button>
      <button type="button" role="menuitem" onClick={() => pick('trip')}><span aria-hidden="true">🧳</span>
        <span><strong>Trip</strong><small>A vacation, getaway or journey</small></span></button>
      <button type="button" role="menuitem" onClick={() => pick('wishlist')}><span aria-hidden="true">🌍</span>
        <span><strong>Place to go</strong><small>Add to your travel wishlist</small></span></button>
      <button type="button" role="menuitem" onClick={() => pick('restaurantWish')}><span aria-hidden="true">☆</span>
        <span><strong>Restaurant to try</strong><small>Save it for later</small></span></button>
    </div>
  </details>;
}

function SettingsDialog({ onClose, notify, onImported }) {
  const [homeCountry, setHomeCountry] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  useEffect(() => {
    travelApi.settings().then((settings) => setHomeCountry(settings.homeCountry)).catch((err) => setError(err.message));
  }, []);

  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return <FormDialog title="Travel settings" onClose={onClose} isBusy={busy}>
    <form className="tx-form" onSubmit={(event) => {
      event.preventDefault();
      run(async () => { await travelApi.updateSettings({ homeCountry }); notify('Settings saved.'); onImported(); onClose(); });
    }}>
      <TextField label="Home country" value={homeCountry} onChange={setHomeCountry} maxLength={100} wide
        hint="Trips in other countries count as international in your statistics." />
      <fieldset className="tx-field-wide tx-backup">
        <legend>Backup</legend>
        <p className="tx-help">Download the trips, restaurants and wishlist you added as a file, or restore them from one. Photos stay
          in the family database (they are covered by its regular backup) and are not part of this file.</p>
        <div className="tx-row-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => run(async () => {
            const data = await travelApi.exportData();
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `travel-backup-${data.exportedAt.slice(0, 10)}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          })}><DownloadIcon />Download backup</button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(event) => {
            const [file] = event.target.files;
            event.target.value = '';
            if (!file) return;
            run(async () => {
              let backup;
              try { backup = JSON.parse(await file.text()); } catch { throw new Error('That file is not a travel backup.'); }
              const counts = await travelApi.importData(backup);
              notify(`Restored ${plural(counts.trips, 'trip')}, ${plural(counts.restaurants, 'restaurant')}, `
                + `${plural(counts.wishlist, 'wishlist item')}${counts.skipped ? `; skipped ${counts.skipped} already here` : ''}.`);
              onImported();
            });
          }} />
          <button type="button" className="secondary-button" disabled={busy} onClick={() => fileInput.current.click()}><UploadIcon />Restore from backup…</button>
        </div>
      </fieldset>
      {error && <p className="tx-error" role="alert">{error}</p>}
      <div className="tx-form-actions">
        <button type="button" className="cancel-button" onClick={onClose} disabled={busy}>Close</button>
        <button type="submit" className="primary-button" disabled={busy}>Save</button>
      </div>
    </form>
  </FormDialog>;
}

function SearchResults({ query, results, error, loading, onOpen }) {
  const [sort, setSort] = useState('recent');
  const [type, setType] = useState('');
  const shown = useMemo(() => sortItems(results.filter((item) => !type || item.type === type), sort,
    (item) => ({ name: item.title, rating: item.rating, date: item.date })), [results, sort, type]);
  const types = [...new Set(results.map((item) => item.type))];
  return <section className="tx-section" aria-label={`Search results for ${query}`}>
    <div className="tx-toolbar">
      <p className="tx-count" role="status">{loading ? 'Searching…' : `${plural(shown.length, 'result')} for “${query}”`}</p>
      {types.length > 1 && <label className="tx-inline-select">Show<select value={type} onChange={(event) => setType(event.target.value)}>
        <option value="">Everything</option>{types.map((item) => <option key={item} value={item}>{RESULT_TYPES[item][1]}</option>)}</select></label>}
      <label className="tx-inline-select">Sort<select value={sort} onChange={(event) => setSort(event.target.value)}>
        {SORTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    </div>
    {error && <p className="error-message" role="alert">{error}</p>}
    {!loading && !error && !shown.length && <p className="tx-help">Nothing matches. Try a restaurant, city, dish or a word from your journal.</p>}
    <ul className="tx-results">
      {shown.map((item) => <li key={`${item.type}-${item.id}`}>
        <button type="button" className="tx-recent-row" onClick={() => onOpen(item)}>
          <Thumb photoId={item.photoId} className="tx-brief-thumb" fallback={RESULT_TYPES[item.type][0]} />
          <span className="tx-recent-text">
            <strong>{item.title}{item.isFavorite && <span aria-label="Favorite"> ♥</span>}</strong>
            <span className="tx-help">{[RESULT_TYPES[item.type][1], item.subtitle, item.date && shortDate(item.date)].filter(Boolean).join(' · ')}</span>
            <span className="tx-snippet"><em>{item.matched}:</em> {item.snippet}</span>
          </span>
          {item.rating !== null && item.rating !== undefined && <StarDisplay rating={item.rating} label={item.title} />}
        </button>
      </li>)}
    </ul>
  </section>;
}

// searchRequest: { query } fills the search, or { tripId } opens that trip.
// onOpenRestaurants: opens the Restaurants page (its overview tile links there).
const TravelExperiences = forwardRef(function TravelExperiences({
  searchRequest = null, startOnFirstTab = false, onOpenRestaurants = () => {},
}, ref) {
  const [tab, setTab] = usePersistentState('travel.tab', 'dashboard', (value) => TABS.some((item) => item.id === value), startOnFirstTab);
  const [detail, setDetail] = useState(null); // { type: 'trip' | 'restaurant', id }
  const [trips, setTrips] = useState([]);
  const [restaurants, setRestaurants] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState(null);
  const [query, setQuery] = useState('');
  // Opened from the search across sections: show this section's results.
  useEffect(() => {
    if (!searchRequest) return;
    setQuery(searchRequest.query || '');
    setDetail(searchRequest.tripId ? { type: 'trip', id: searchRequest.tripId } : null);
  }, [searchRequest]);
  const [search, setSearch] = useState({ results: [], loading: false, error: '' });
  const scrollRef = useRef(0);

  const notify = useCallback((message, onUndo) => setNotice({ id: Date.now(), message, onUndo }), []);

  const loadAll = useCallback(async () => {
    try {
      const [tripRows, restaurantRows, wishlistRows] = await Promise.all([
        travelApi.trips(), travelApi.restaurants(), travelApi.wishlist(),
      ]);
      setTrips(tripRows);
      setRestaurants(restaurantRows);
      setWishlist(wishlistRows);
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(() => {
    loadAll();
    setRefreshKey((value) => value + 1);
  }, [loadAll]);

  useEffect(() => {
    loadAll();
    travelApi.aiStatus().then((status) => setAiEnabled(Boolean(status.enabled))).catch(() => setAiEnabled(false));
  }, [loadAll]);

  // Search everything the family wrote, a moment after typing stops.
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) { setSearch({ results: [], loading: false, error: '' }); return undefined; }
    let current = true;
    setSearch((value) => ({ ...value, loading: true }));
    const timer = setTimeout(() => {
      travelApi.search(text).then((results) => current && setSearch({ results, loading: false, error: '' }))
        .catch((error) => current && setSearch({ results: [], loading: false, error: error.message }));
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query, refreshKey]);

  const companions = useMemo(() => knownCompanions(trips), [trips]);

  function open(type, id) {
    scrollRef.current = window.scrollY;
    setDetail({ type, id });
    setQuery('');
    window.scrollTo?.(0, 0);
  }
  const openTrip = (id) => open('trip', id);
  const openRestaurant = (id) => open('restaurant', id);
  function closeDetail() {
    setDetail(null);
    requestAnimationFrame(() => window.scrollTo?.(0, scrollRef.current));
  }
  function showTab(id) {
    if (id === 'restaurants') { onOpenRestaurants(); return; }
    setDetail(null);
    setQuery('');
    setTab(id);
  }
  useImperativeHandle(ref, () => ({ openFirstTab: () => showTab('dashboard') }));

  function saved(type) {
    return (record, message) => {
      setDialog(null);
      notify(message);
      refresh();
      if (type) open(type, record.id);
    };
  }

  async function toggleTripFavorite(trip) {
    try {
      await travelApi.updateTrip(trip.id, { isFavorite: !trip.isFavorite });
      refresh();
    } catch (error) {
      notify(error.message);
    }
  }

  function deleted(kind, item) {
    setDetail(null);
    refresh();
    notify(`Deleted “${item.name}”.`, async () => {
      try {
        if (kind === 'trip') await travelApi.restoreTrip(item.id);
        else await travelApi.restoreRestaurant(item.id);
        refresh();
        open(kind, item.id);
      } catch (error) {
        notify(error.message);
      }
    });
  }

  function openSearchResult(item) {
    if (item.restaurantId) openRestaurant(item.restaurantId);
    else if (item.tripId) openTrip(item.tripId);
    else if (item.type === 'wishlist') showTab('wishlist');
  }

  const searching = query.trim().length >= 2;
  return <section className="page-content travel-page" aria-labelledby="travel-heading">
    <h1 id="travel-heading" className="visually-hidden">Travel & Experiences</h1>
    <nav className="section-tabs" aria-label="Travel sections">
      {TABS.map((item) => {
        const active = tab === item.id && !detail && !searching;
        return <button type="button" key={item.id} className={active ? 'active' : ''} aria-pressed={active}
          onClick={() => showTab(item.id)}><TabIcon icon={item.icon} color={item.color} />{item.label}</button>;
      })}
    </nav>

    {/* The trip list has its own search and "+ Trip" bar, as Restaurants does,
        so the Travel-wide one is left out there. */}
    {!(tab === 'trips' && !detail && !searching) && <div className="tx-toolbar-panel">
      <label className="search-box tx-global-search">
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input type="search" aria-label="Search all travel and restaurant memories" placeholder="Search everything in Travel…"
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="tx-header-actions">
        <button type="button" className="secondary-button" onClick={() => setDialog({ type: 'settings' })}><SettingsIcon />Settings</button>
        <AddMenu onPick={(type) => setDialog({ type })} />
      </div>
    </div>}

    {loadError && <p className="error-message" role="alert">Could not load your travel journal. {loadError}
      <button type="button" className="retry-button" onClick={refresh}>Retry</button></p>}

    {searching ? <SearchResults query={query.trim()} {...search} onOpen={openSearchResult} />
      : detail?.type === 'trip' ? <TripDetail key={`trip-${detail.id}`} tripId={detail.id} trips={trips} restaurants={restaurants}
        companions={companions} aiEnabled={aiEnabled} onBack={closeDetail} onChanged={refresh}
        onDeleted={(trip) => deleted('trip', trip)} onOpenRestaurant={openRestaurant} notify={notify} />
        : detail?.type === 'restaurant' ? <RestaurantDetail key={`restaurant-${detail.id}`} restaurantId={detail.id}
          restaurants={restaurants} trips={trips} companions={companions} onBack={closeDetail} onChanged={refresh}
          onDeleted={(restaurant) => deleted('restaurant', restaurant)} onOpenTrip={openTrip} notify={notify} />
          : <>
            {tab === 'dashboard' && <TravelDashboard refreshKey={refreshKey} onTab={showTab} onOpenTrip={openTrip}
              onOpenRestaurant={openRestaurant} onAddVisit={() => setDialog({ type: 'visit' })} onAddTrip={() => setDialog({ type: 'trip' })} />}
            <TripJournal hidden={tab !== 'trips'} trips={trips} isLoading={loading} onOpen={openTrip}
              onAdd={() => setDialog({ type: 'trip' })} onToggleFavorite={toggleTripFavorite} />
            {tab === 'map' && <TravelMap refreshKey={refreshKey} onOpenTrip={openTrip} onOpenRestaurant={openRestaurant} />}
            {tab === 'insights' && <div className="tx-stack">
              <AiPanel enabled={aiEnabled} onOpenRecord={(ref) => open(ref.type, ref.id)} />
              <TravelAnalytics refreshKey={refreshKey} onOpenTrip={openTrip} onOpenRestaurant={openRestaurant} />
            </div>}
            {tab === 'review' && <TravelYearReview refreshKey={refreshKey} onOpenTrip={openTrip} onOpenRestaurant={openRestaurant} />}
            {tab === 'wishlist' && <TravelWishlist items={wishlist} restaurants={restaurants} onChanged={refresh} notify={notify}
              onOpenRestaurant={openRestaurant} onAddRestaurant={() => setDialog({ type: 'restaurantWish' })}
              onPlanTrip={(item) => setDialog({ type: 'trip', preset: {
                name: `Trip to ${item.name}`, destination: item.city || item.name, city: item.city, state: item.state,
                country: item.country, latitude: item.latitude, longitude: item.longitude,
              } })} />}
          </>}

    {dialog?.type === 'visit' && <AddVisitDialog restaurants={restaurants} trips={trips} companions={companions}
      presetRestaurant={dialog.restaurant} onSaved={saved('restaurant')} onClose={() => setDialog(null)} />}
    {dialog?.type === 'trip' && <TripDialog preset={dialog.preset} companions={companions} onSaved={saved('trip')} onClose={() => setDialog(null)} />}
    {dialog?.type === 'wishlist' && <WishlistDialog onSaved={(record, message) => { saved()(record, message); showTab('wishlist'); }}
      onClose={() => setDialog(null)} />}
    {dialog?.type === 'restaurantWish' && <RestaurantDialog wishlist restaurants={restaurants} onSaved={(record, message) => { saved()(record, message); showTab('wishlist'); }}
      onClose={() => setDialog(null)} />}
    {dialog?.type === 'settings' && <SettingsDialog onClose={() => setDialog(null)} notify={notify} onImported={refresh} />}

    {notice && <UndoToast key={notice.id} message={notice.message} onUndo={notice.onUndo} onDismiss={() => setNotice(null)} />}
  </section>;
});

export default TravelExperiences;
