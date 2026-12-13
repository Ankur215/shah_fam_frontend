// The Travel & Experiences overview: what happened lately, then insights for
// all time or one year. Every number comes from /api/travel/analytics, which
// counts the family's own records.
import { useEffect, useState } from 'react';
import EmptyState from './EmptyState';
import GroupHeader from './GroupHeader';
import { AddIcon, BadgeGlyph, PrintIcon } from './icons';
import { ColumnChart, RankBars, SplitBar } from './TravelCharts';
import { StarDisplay } from './TravelFields';
import { Lightbox, Thumb } from './TravelPhotos';
import { photoUrl, travelApi } from './travelApi';
import { SkeletonDashboard } from './TravelSkeleton';
import { money, plural, shortDate } from './travelFormat';
import { localDateString } from './dates';

// [key, label, glyph, icon color, tab]. Glyphs are plain text so they show
// white on the round colored badge used across the site.
const SUMMARY_TILES = [
  ['trips', 'Trips taken', '✈\uFE0E', 'indigo', 'trips'],
  ['countries', 'Countries', '◎', 'teal', 'map'],
  ['restaurants', 'Restaurants', 'Ψ', 'orange', 'restaurants'],
  ['attractions', 'Places & activities', '★', 'amber', 'trips'],
];

const TYPE_ICONS = { trip: '🧳', place: '📍', hotel: '🏨', restaurant: '🍽' };

export function SummaryTiles({ summary, onTab }) {
  return <div className="tx-stat-grid" role="list" aria-label="Summary">
    {SUMMARY_TILES.map(([key, label, icon, color, tab]) => <button type="button" role="listitem" key={key} className="tx-stat"
      onClick={() => onTab(tab)}>
      <span className={`tx-stat-icon icon-badge icon-badge-${color}`} aria-hidden="true"><BadgeGlyph glyph={icon} /></span>
      <span className="tx-stat-text">
        <span className="tx-stat-label">{label}</span>
        <strong className="tx-stat-value">{summary[key].toLocaleString()}</strong>
      </span>
    </button>)}
  </div>;
}

export function InsightCards({ insights }) {
  if (!insights.length) return null;
  return <ul className="tx-insights" aria-label="Personal insights">
    {insights.map((item) => <li key={item.key} className="tx-insight">
      <span className="tx-insight-label">{item.label}</span>
      <strong className="tx-insight-value">{item.value}</strong>
      <span className="tx-help">{item.detail}</span>
    </li>)}
  </ul>;
}

function BriefList({ items, onOpen, empty, metric }) {
  if (!items.length) return <p className="tx-help">{empty}</p>;
  return <ol className="tx-brief-list">
    {items.map((item) => <li key={item.id}>
      <Thumb photoId={item.coverPhotoId} className="tx-brief-thumb" fallback={item.cuisine !== undefined ? '🍽' : '🧳'} />
      <div>
        <button type="button" className="tx-title-button" onClick={() => onOpen(item)}>{item.name}</button>
        <span className="tx-help">{metric(item)}</span>
      </div>
    </li>)}
  </ol>;
}

// `skip` leaves out the request (when the caller already has the numbers).
function useAnalytics(year, refreshKey, skip = false) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  useEffect(() => {
    if (skip) return undefined;
    let current = true;
    setState((previous) => ({ ...previous, loading: true }));
    travelApi.analytics(year).then((data) => current && setState({ data, error: '', loading: false }))
      .catch((error) => current && setState({ data: null, error: error.message, loading: false }));
    return () => { current = false; };
  }, [year, refreshKey, skip]);
  return state;
}

const restaurantMetric = (item) => [item.averageRating !== null ? `${item.averageRating}★` : 'Not rated',
  plural(item.visitCount, 'visit'), item.location].filter(Boolean).join(' · ');

// Trips and meals from this calendar day in earlier years. Shows nothing on
// days without any.
function OnThisDay({ refreshKey, onOpen }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let current = true;
    travelApi.onThisDay(localDateString()).then((result) => current && setItems(result.items)).catch(() => current && setItems([]));
    return () => { current = false; };
  }, [refreshKey]);
  if (!items.length) return null;
  return <section className="tx-panel tx-on-this-day" aria-labelledby="tx-otd-heading">
    <h3 id="tx-otd-heading"><span aria-hidden="true">🕰 </span>On this day</h3>
    <ul className="tx-otd-list">
      {items.map((item) => <li key={`${item.type}-${item.id}`}>
        <button type="button" onClick={() => onOpen(item)}>
          <Thumb photoId={item.photoId} className="tx-otd-thumb" fallback={TYPE_ICONS[item.type]} />
          <span className="tx-otd-text">
            <span className="tx-otd-when">{item.yearsAgo === 1 ? '1 year ago' : `${item.yearsAgo} years ago`}</span>
            <strong>{item.title}</strong>
            <span className="tx-help">{[item.type === 'restaurant' ? 'Ate here' : '', item.subtitle, shortDate(item.date)].filter(Boolean).join(' · ')}</span>
            {item.rating !== null && <StarDisplay rating={item.rating} label={item.title} />}
          </span>
        </button>
      </li>)}
    </ul>
  </section>;
}

export function TravelDashboard({ refreshKey, onTab, onOpenTrip, onOpenRestaurant, onAddVisit, onAddTrip, hidden, ai }) {
  const { data, error, loading } = useAnalytics(null, refreshKey);
  const [photos, setPhotos] = useState([]);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    let current = true;
    travelApi.photos().then((rows) => current && setPhotos(rows)).catch(() => current && setPhotos([]));
    return () => { current = false; };
  }, [refreshKey]);

  if (hidden) return null;
  if (error) return <p className="error-message" role="alert">Could not load your travel dashboard. {error}</p>;
  if (loading && !data) return <SkeletonDashboard label="Loading your travels…" />;
  const { summary, recent } = data;
  const isEmpty = !summary.trips && !summary.restaurants && !data.recent.length;

  if (isEmpty) {
    return <section className="tx-welcome" aria-labelledby="tx-welcome-heading">
      <h2 id="tx-welcome-heading">Your family’s memory book for travel and food</h2>
      <p>Keep every trip, restaurant, dish and favorite place in one private place — then look back on where you’ve been,
        what you loved, and what to do again.</p>
      <div className="tx-welcome-actions">
        <button type="button" className="primary-button" onClick={onAddVisit}><AddIcon />Restaurant visit</button>
        <button type="button" className="secondary-button" onClick={onAddTrip}><AddIcon />Trip</button>
      </div>
    </section>;
  }

  const openRecent = (item) => (item.restaurantId ? onOpenRestaurant(item.restaurantId) : onOpenTrip(item.tripId));
  return <div className="tx-dashboard">
    {/* What happened lately (always all time); printing a year leaves it out. */}
    <div className="tx-dashboard tx-no-print">
      <SummaryTiles summary={summary} onTab={onTab} />
      <OnThisDay refreshKey={refreshKey} onOpen={openRecent} />
      <div className={photos.length ? 'tx-two-col' : ''}>
        <section className="tx-panel" aria-labelledby="tx-recent-heading">
          <h3 id="tx-recent-heading">Recent experiences</h3>
          <ul className="tx-recent">
            {recent.map((item) => <li key={`${item.type}-${item.id}`}>
              <button type="button" className="tx-recent-row" onClick={() => openRecent(item)}>
                <Thumb photoId={item.photoId} className="tx-brief-thumb" fallback={TYPE_ICONS[item.type]} />
                <span className="tx-recent-text">
                  <strong>{item.title}</strong>
                  <span className="tx-help">{[item.subtitle, shortDate(item.date)].filter(Boolean).join(' · ')}</span>
                </span>
                {item.rating !== null && <StarDisplay rating={item.rating} label={item.title} />}
              </button>
            </li>)}
          </ul>
        </section>

        {photos.length > 0 && <section className="tx-panel" aria-labelledby="tx-memories-heading">
          <div className="tx-panel-head">
            <h3 id="tx-memories-heading">Memories</h3>
            <span className="tx-help">{plural(photos.length, 'photo')}</span>
          </div>
          <ul className="tx-mosaic">
            {photos.slice(0, 12).map((photo, index) => <li key={photo.id}>
              <button type="button" onClick={() => setOpen(index)} aria-label={`Open photo from ${photo.context.name}`}>
                <img src={photoUrl(photo.id, true)} alt="" loading="lazy" />
                <span className="tx-mosaic-label">{photo.context.name}</span>
              </button>
            </li>)}
          </ul>
          {open !== null && <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)}
            contextLabel={(photo) => photo.context.name} />}
        </section>}
      </div>
    </div>

    <TravelAnalytics refreshKey={refreshKey} allTime={data} ai={ai} onOpenTrip={onOpenTrip} onOpenRestaurant={onOpenRestaurant} />
  </div>;
}

function InsightPanel({ insights }) {
  return <section className="tx-panel" aria-labelledby="tx-insights-heading">
    <h3 id="tx-insights-heading">Personal insights</h3>
    {insights.length ? <InsightCards insights={insights} />
      : <p className="tx-help">Insights appear as you add trips, ratings and restaurant visits.</p>}
  </section>;
}

// Prints the page (with one year picked, a keepsake of that year), without
// the app's menus and buttons.
function printPage() {
  document.body.classList.add('tx-printing');
  const done = () => { document.body.classList.remove('tx-printing'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 1000);
}

// "All time" and the latest years as buttons; older years in a menu.
const YEAR_BUTTONS = 5;
function YearPicker({ years, year, onChange }) {
  const recent = years.slice(0, YEAR_BUTTONS).map(String);
  const earlier = years.slice(YEAR_BUTTONS).map(String);
  return <>
    <div className="tx-segmented" role="group" aria-label="Year">
      <button type="button" aria-pressed={!year} onClick={() => onChange('')}>All time</button>
      {recent.map((item) => <button type="button" key={item} aria-pressed={item === year} onClick={() => onChange(item)}>{item}</button>)}
    </div>
    {earlier.length > 0 && <label className="tx-inline-select">Earlier
      <select value={earlier.includes(year) ? year : ''} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose…</option>
        {earlier.map((item) => <option key={item} value={item}>{item}</option>)}
      </select></label>}
  </>;
}

function ChipList({ label, items, limit = 12 }) {
  if (!items.length) return null;
  return <div className="tx-review-firsts">
    <h4>{label}</h4>
    <ul className="tx-chips">
      {items.slice(0, limit).map((item) => <li key={item} className="tx-chip">{item}</li>)}
      {items.length > limit && <li className="tx-chip">+{items.length - limit} more</li>}
    </ul>
  </div>;
}

// For one year: the countries, cities and restaurants that were new that year.
function NewThisYear({ year, firsts }) {
  if (!firsts || (!firsts.countries.length && !firsts.cities.length && !firsts.restaurants)) return null;
  return <section className="tx-panel" aria-labelledby="tx-a-new">
    <h3 id="tx-a-new"><span aria-hidden="true">✨ </span>New in {year}</h3>
    <ChipList label={`First time in ${plural(firsts.countries.length, 'country', 'countries')}`} items={firsts.countries} />
    <ChipList label={plural(firsts.cities.length, 'new city', 'new cities')} items={firsts.cities} />
    {firsts.restaurants > 0 && <p className="tx-review-line">
      Tried <strong>{plural(firsts.restaurants, 'restaurant')}</strong> for the first time.</p>}
  </section>;
}

// Insights for all time or one year. `allTime` (the overview's numbers) saves
// loading them again; `ai` is the optional "Ask your memories" panel.
export default function TravelAnalytics({ refreshKey, onOpenTrip, onOpenRestaurant, hidden, allTime, ai }) {
  const [year, setYear] = useState('');
  const fetched = useAnalytics(year, refreshKey, Boolean(allTime) && !year);
  const { data, error, loading } = allTime && !year ? { data: allTime, error: '', loading: false } : fetched;
  if (hidden) return null;
  if (error) return <p className="error-message" role="alert">Could not load analytics. {error}</p>;
  if (!data) return <p className="tx-help" role="status">Calculating…</p>;
  const { travel, restaurants, summary, insights } = data;
  const nothing = !summary.trips && !summary.restaurants;

  return <section className="tx-analytics" aria-busy={loading} aria-labelledby="tx-insights-title">
    <GroupHeader id="tx-insights-title" title="Insights">
      <span className="tx-no-print rf-year-controls"><YearPicker years={data.years} year={year} onChange={setYear} />
        {year && !nothing && <button type="button" className="secondary-button" onClick={printPage}><PrintIcon />Print / Save as PDF</button>}
      </span>
    </GroupHeader>
    {ai}
    <p className="tx-help">Calculated from {plural(summary.trips, 'trip')} and {plural(restaurants.visitCount, 'restaurant visit')}
      {year ? ` in ${year}` : ''}.</p>
    {nothing ? <EmptyState icon="📊" title={year ? `Nothing recorded in ${year}` : 'No data yet'}>
      Analytics are calculated from the trips and restaurant visits you add.</EmptyState> : <>
      {/* Only once that year's numbers are in, not the last year's while loading. */}
      {year && data.year === Number(year) && <NewThisYear year={year} firsts={data.firsts} />}
      <InsightPanel insights={insights} />

      <section className="tx-panel" aria-labelledby="tx-a-travel">
        <h3 id="tx-a-travel">Travel</h3>
        <div className="tx-mini-stats">
          <div><strong>{travel.tripCount}</strong><span>trips</span></div>
          <div><strong>{travel.totalDays}</strong><span>days traveling</span></div>
          <div><strong>{travel.averageDuration ?? '—'}</strong><span>average days per trip</span></div>
          <div><strong>{summary.countries}</strong><span>countries</span></div>
          <div><strong>{travel.states.length}</strong><span>states / regions</span></div>
          <div><strong>{summary.cities}</strong><span>cities</span></div>
        </div>
        <div className="tx-chart-grid">
          {!year && travel.byYear.length > 0 && <ColumnChart title="Trips per year" valueLabel="trips"
            data={travel.byYear.map((row) => ({ label: String(row.year), value: row.trips, detail: plural(row.days, 'travel day') }))} />}
          <ColumnChart title="Travel frequency by month" valueLabel="trips started" description="When trips began."
            data={travel.byMonth.map((row) => ({ label: row.month, short: row.month.slice(0, 3), value: row.count }))} />
          {travel.countries.length > 0 && <RankBars title="Countries visited" valueLabel="records"
            description="Trips, places, stays and meals in each country." items={travel.countries.map((item) => ({ label: item.name, value: item.count }))} />}
          {travel.states.length > 0 && <RankBars title="States & regions" valueLabel="records" items={travel.states.map((item) => ({ label: item.name, value: item.count }))} />}
          {travel.cities.length > 0 && <RankBars title="Cities" valueLabel="records" items={travel.cities.map((item) => ({ label: item.name, value: item.count }))} />}
          {travel.topDestinations.length > 0 && <RankBars title="Most visited destinations" valueLabel="trips"
            items={travel.topDestinations.map((item) => ({ label: item.name, value: item.count, detail: item.years.join(', ') }))} />}
        </div>
        <div className="tx-two-col">
          <div>
            <h4 className="tx-subhead">Most memorable trips</h4>
            <BriefList items={travel.memorableTrips} onOpen={(item) => onOpenTrip(item.id)} empty="Rate your trips to see the most memorable."
              metric={(item) => [`${item.rating}★`, shortDate(item.startDate), item.location].filter(Boolean).join(' · ')} />
          </div>
          <div>
            <h4 className="tx-subhead">Domestic vs international</h4>
            {travel.domesticInternational ? <SplitBar title="Domestic vs international trips" parts={[
              { label: 'Domestic', value: travel.domesticInternational.domestic },
              { label: 'International', value: travel.domesticInternational.international },
            ]} /> : <p className="tx-help">Set your home country in Settings to see this.</p>}
            <h4 className="tx-subhead">Trip spending</h4>
            {travel.expenses.length ? <ul className="tx-plain-list">{travel.expenses.map((row) => <li key={row.currency}>
              Average {money(row.average, row.currency)} per trip · {money(row.total, row.currency)} over {plural(row.count, 'trip')}
            </li>)}</ul> : <p className="tx-help">Add actual expenses to trips to see spending.</p>}
            {travel.tripTypes.length > 0 && <p className="tx-help">Trip types: {travel.tripTypes.map((item) => `${item.name} (${item.count})`).join(', ')}</p>}
          </div>
        </div>
      </section>

      <section className="tx-panel" aria-labelledby="tx-a-restaurants">
        <h3 id="tx-a-restaurants">Restaurants</h3>
        <div className="tx-mini-stats">
          <div><strong>{restaurants.restaurantCount}</strong><span>restaurants</span></div>
          <div><strong>{restaurants.visitCount}</strong><span>visits</span></div>
          <div><strong>{restaurants.averageRating ?? '—'}{restaurants.averageRating !== null && '★'}</strong><span>average rating ({restaurants.ratedVisitCount} rated)</span></div>
          <div><strong>{restaurants.favoriteCount}</strong><span>favorites</span></div>
          <div><strong>{restaurants.vegetarianFriendlyCount}</strong><span>vegetarian-friendly</span></div>
        </div>
        <div className="tx-chart-grid">
          {restaurants.cuisines.length > 0 && <RankBars title="Cuisine distribution" valueLabel="visits"
            items={restaurants.cuisines.map((item) => ({ label: item.name, value: item.count,
              detail: [plural(item.restaurants, 'restaurant'), item.averageRating !== null && `${item.averageRating}★ avg`].filter(Boolean).join(' · ') }))} />}
          {restaurants.ratingsByCity.length > 0 && <RankBars title="Average rating by city" valueLabel="stars" formatValue={(value) => `${value}★`}
            items={restaurants.ratingsByCity.map((item) => ({ label: item.city, value: item.averageRating, detail: plural(item.ratedVisits, 'rated visit') }))} />}
          {restaurants.lovedDishes.length > 0 && <RankBars title="Most loved dishes" valueLabel="times rated 4★+ or favorited"
            items={restaurants.lovedDishes.map((item) => ({ label: item.name, value: item.count }))} />}
        </div>
        <div className="tx-three-col">
          <div><h4 className="tx-subhead">Top 10 rated</h4>
            <BriefList items={restaurants.topRated} onOpen={(item) => onOpenRestaurant(item.id)} empty="No rated visits yet." metric={restaurantMetric} /></div>
          <div><h4 className="tx-subhead">Most visited</h4>
            <BriefList items={restaurants.mostVisited} onOpen={(item) => onOpenRestaurant(item.id)} empty="No visits yet." metric={restaurantMetric} /></div>
          <div><h4 className="tx-subhead">Most recommended</h4>
            <BriefList items={restaurants.mostRecommended} onOpen={(item) => onOpenRestaurant(item.id)}
              empty="Answer “Would you recommend it?” on visits to see this."
              metric={(item) => `Recommended on ${plural(item.recommendCount, 'visit')}`} /></div>
        </div>
        <div>
          <div><h4 className="tx-subhead">Spending per visit</h4>
            {restaurants.spending.length ? <ul className="tx-plain-list">{restaurants.spending.map((row) => <li key={row.currency}>
              Average {money(row.average, row.currency)} per visit · {money(row.total, row.currency)} over {plural(row.count, 'visit')}
            </li>)}</ul> : <p className="tx-help">Add the amount spent on visits to see this.</p>}</div>
        </div>
      </section>
    </>}
  </section>;
}
